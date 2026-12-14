# frozen_string_literal: true

require 'rails_helper'

RSpec.describe RagRetriever do
  it 'returns abstained: true when vector store returns no chunks above threshold' do
    llm_port = instance_double(RubyLlmBedrockAdapter, embed_query: Array.new(1024, 0.1))
    vector_port = instance_double(PgvectorAdapter, search: [])

    result = described_class.new(llm_port: llm_port, vector_store_port: vector_port)
                            .retrieve(query: 'domanda fuori ambito', bucket_kinds: ['company_policy'])

    expect(result[:abstained]).to be(true)
    expect(result[:citations]).to eq([])
  end
end
