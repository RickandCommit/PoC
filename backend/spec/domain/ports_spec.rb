# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Hexagonal Ports' do
  let(:dummy_llm) { Class.new { include Ports::LlmPort }.new }
  let(:dummy_nexum) { Class.new { include Ports::NexumPort }.new }
  let(:dummy_vector) { Class.new { include Ports::VectorStorePort }.new }
  let(:dummy_parser) { Class.new { include Ports::ParserPort }.new }

  it 'raises NotImplementedError for unimplemented LlmPort methods' do
    expect { dummy_llm.generate_reply(messages: []) }.to raise_error(NotImplementedError)
    expect { dummy_llm.embed_documents(['a']) }.to raise_error(NotImplementedError)
    expect { dummy_llm.embed_query('a') }.to raise_error(NotImplementedError)
  end

  it 'raises NotImplementedError for unimplemented LlmPort metadata methods' do
    expect { dummy_llm.embedding_model }.to raise_error(NotImplementedError)
    expect { dummy_llm.embedding_dimensions }.to raise_error(NotImplementedError)
  end

  it 'raises NotImplementedError for unimplemented NexumPort methods' do
    expect { dummy_nexum.lookup_employee({}) }.to raise_error(NotImplementedError)
    expect { dummy_nexum.fetch_balances(employee_ref: 'e1', year: 2026) }.to raise_error(NotImplementedError)
    expect { dummy_nexum.preview_request(employee_ref: 'e1', payload: {}) }.to raise_error(NotImplementedError)
    expect do
      dummy_nexum.create_request(employee_ref: 'e1', payload: {}, idempotency_key: 'k1')
    end.to raise_error(NotImplementedError)
  end

  it 'raises NotImplementedError for unimplemented VectorStorePort and ParserPort methods' do
    doc = Struct.new(:id).new(1)
    expect { dummy_vector.upsert_chunks(document: doc, chunks: []) }.to raise_error(NotImplementedError)
    expect do
      dummy_vector.search(query_embedding: [0.0], bucket_kinds: ['company_policy'], min_similarity: 0.35)
    end.to raise_error(NotImplementedError)
    expect { dummy_parser.submit(nil, filename: 'test.pdf') }.to raise_error(NotImplementedError)
    expect { dummy_parser.markdown('task-1') }.to raise_error(NotImplementedError)
  end

  it 'connects concrete adapter errors to port-level error classes' do
    expect(RubyLlmBedrockAdapter::UnavailableError.ancestors).to include(Ports::LlmPort::UnavailableError)
    expect(DoclingAdapter::TransientError.ancestors).to include(Ports::ParserPort::TransientError)
    expect(Nexum::UnavailableError.ancestors).to include(Ports::NexumPort::UnavailableError)
    expect(Nexum::ApiError.ancestors).to include(Ports::NexumPort::Error)
  end
end
