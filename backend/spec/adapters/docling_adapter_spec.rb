# frozen_string_literal: true

require 'rails_helper'

RSpec.describe DoclingAdapter do
  let(:base_url) { 'http://docling.test:5001' }
  let(:adapter) { described_class.new(base_url: base_url, api_key: 'secret-key') }

  it 'submits PDF, polls status, and extracts markdown' do
    stub_request(:post, "#{base_url}/v1/convert/file/async")
      .with(headers: { 'X-Api-Key' => 'secret-key' })
      .to_return(status: 200, headers: { 'Content-Type' => 'application/json' }, body: { task_id: 't-1' }.to_json)
    stub_request(:get, "#{base_url}/v1/status/poll/t-1")
      .to_return(status: 200, headers: { 'Content-Type' => 'application/json' },
                 body: { task_status: 'success' }.to_json)
    stub_request(:get, "#{base_url}/v1/result/t-1")
      .to_return(status: 200, headers: { 'Content-Type' => 'application/json' },
                 body: { status: 'success', errors: [], document: { md_content: "# Titolo\nContenuto" } }.to_json)

    io = StringIO.new("%PDF-1.4\n...")
    task_id = adapter.submit(io, filename: 'regolamento.pdf')
    expect(adapter.status(task_id)).to eq(:success)
    expect(adapter.markdown(task_id)).to include('# Titolo')
  end

  it 'raises PermanentError when extracted markdown is empty' do
    stub_request(:get, "#{base_url}/v1/result/t-empty")
      .to_return(status: 200, headers: { 'Content-Type' => 'application/json' },
                 body: { status: 'success', errors: [], document: { md_content: '   ' } }.to_json)

    expect { adapter.markdown('t-empty') }.to raise_error(DoclingAdapter::PermanentError, /no_text_extractable/)
  end

  it 'raises TransientError on 503' do
    stub_request(:get, "#{base_url}/v1/status/poll/t-err").to_return(status: 503)

    expect { adapter.status('t-err') }.to raise_error(DoclingAdapter::TransientError)
  end
end
