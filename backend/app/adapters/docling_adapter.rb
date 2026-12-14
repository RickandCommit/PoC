# frozen_string_literal: true

# Adapter HTTP asincrono verso Docling Serve (docs/architettura_poc.md §2.3).
class DoclingAdapter
  include Ports::ParserPort

  class TransientError < Ports::ParserPort::TransientError; end
  class PermanentError < Ports::ParserPort::PermanentError; end

  def initialize(
    base_url: ENV.fetch('DOCLING_URL', 'http://docling:5001'),
    api_key: ENV.fetch('DOCLING_API_KEY', nil)
  )
    @http = build_connection(base_url, api_key)
  end

  def submit(io, filename:)
    resp = @http.post('/v1/convert/file/async', submit_payload(io, filename))
    raise_for(resp)
    resp.body.fetch('task_id')
  rescue Faraday::TimeoutError, Faraday::ConnectionFailed => e
    raise TransientError, "Docling unreachable: #{e.class}"
  end

  def status(task_id)
    resp = @http.get("/v1/status/poll/#{task_id}")
    raise_for(resp)
    resp.body.fetch('task_status').to_sym
  rescue Faraday::TimeoutError, Faraday::ConnectionFailed => e
    raise TransientError, "Docling poll failed: #{e.class}"
  end

  def markdown(task_id)
    resp = @http.get("/v1/result/#{task_id}")
    raise_for(resp)
    extract_markdown!(resp.body)
  rescue Faraday::TimeoutError, Faraday::ConnectionFailed => e
    raise TransientError, "Docling result failed: #{e.class}"
  end

  private

  def submit_payload(io, filename)
    {
      files: Faraday::Multipart::FilePart.new(io, 'application/pdf', filename),
      to_formats: 'md', do_ocr: 'true', force_ocr: 'false',
      image_export_mode: 'placeholder', table_mode: 'accurate'
    }
  end

  def build_connection(base_url, api_key)
    Faraday.new(url: base_url) do |f|
      f.request :multipart
      f.response :json, content_type: /\bjson/
      f.options.open_timeout = 5
      f.options.timeout = 30
      f.headers['X-Api-Key'] = api_key if api_key.present?
    end
  end

  def extract_markdown!(body)
    errors = Array(body['errors'])
    unless body['status'] == 'success' && errors.empty?
      raise PermanentError,
            "conversion_failed: #{body['status']} #{errors.first}"
    end

    md = body.dig('document', 'md_content').to_s
    raise PermanentError, 'no_text_extractable' if md.strip.empty?

    md
  end

  def raise_for(resp)
    return if resp.success?
    raise TransientError, "docling #{resp.status}" if resp.status >= 500 || resp.status == 429

    raise PermanentError, "docling #{resp.status}"
  end
end
