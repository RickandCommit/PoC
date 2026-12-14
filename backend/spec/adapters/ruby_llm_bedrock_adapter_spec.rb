# frozen_string_literal: true

require 'rails_helper'

RSpec.describe RubyLlmBedrockAdapter do
  let(:adapter) { described_class.new(mock_mode: true) }

  it 'produces 1024-dim L2-normalized deterministic embeddings' do
    vec = adapter.embed_query('ferie e permessi eggon')
    norm = Math.sqrt(vec.sum { |v| v * v })

    expect(vec.size).to eq(1024)
    expect(norm).to be_within(0.001).of(1.0)
    expect(adapter.embed_documents(%w[uno due]).map(&:size)).to eq([1024, 1024])
  end

  it 'routes mock chat replies via passed tools' do
    result = adapter.generate_reply(messages: [{ role: 'user', content: 'Come funzionano le ferie?' }], tools: [])
    expect(result[:model_id]).to eq('mock-bedrock-claude')
    expect(result[:reply]).to be_a(String)
  end
end
