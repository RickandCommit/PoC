# frozen_string_literal: true

module Documents
  # Job asincrono di conversione PDF -> Markdown tramite Docling Serve (architettura_poc.md §2.3).
  class ConvertJob < ApplicationJob
    queue_as :ingestion
    limits_concurrency to: 1, key: ->(document) { document.id }, duration: 30.minutes

    retry_on Ports::ParserPort::TransientError, wait: :polynomially_longer, attempts: 5

    discard_on(Ports::ParserPort::PermanentError) do |job, error|
      doc = job.arguments.first
      doc.mark_failed!('conversion_failed', 'Impossibile estrarre testo leggibile dal PDF.', detail: error.message)
      AuditLogger.new.record(capability: 'backoffice', operation: 'document.convert', outcome: 'error',
                             error_code: 'conversion_failed', details: { document_id: doc.id })
    end

    POLL_EVERY = 5.seconds
    DEADLINE = 20.minutes

    def perform(document, parser: DoclingAdapter.new)
      document.start_processing!
      submit_if_needed!(document, parser)
      handle_poll_status(document, parser)
    end

    private

    def submit_if_needed!(document, parser)
      return if document.docling_task_id.present?

      task_id = document.file.blob.open { |io| parser.submit(io, filename: document.original_filename) }
      document.update!(docling_task_id: task_id)
    end

    def handle_poll_status(document, parser)
      case parser.status(document.docling_task_id)
      when :success then complete_conversion!(document, parser)
      when :failure then raise Ports::ParserPort::PermanentError, 'conversion_failed'
      else requeue_poll(document)
      end
    end

    def complete_conversion!(document, parser)
      md = parser.markdown(document.docling_task_id)
      document.update!(converted_markdown: md, page_count: estimate_page_count(md))
      Documents::IndexJob.perform_later(document)
    end

    def requeue_poll(document)
      started = document.processing_started_at || document.updated_at || Time.current
      raise Ports::ParserPort::PermanentError, 'conversion_timeout' if started < DEADLINE.ago

      self.class.set(wait: POLL_EVERY).perform_later(document)
    end

    def estimate_page_count(markdown)
      markers = markdown.scan(/<!--\s*page:\s*(\d+)\s*-->/i).flatten.map(&:to_i)
      markers.max || 1
    end
  end
end
