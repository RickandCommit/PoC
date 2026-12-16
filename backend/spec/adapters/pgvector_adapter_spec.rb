# frozen_string_literal: true

require 'rails_helper'

RSpec.describe PgvectorAdapter do
  let(:adapter) { described_class.new }
  let(:embedder) { RubyLlmBedrockAdapter.new(mock_mode: true) }
  let(:policy_bucket) do
    Bucket.find_or_create_by!(slug: 'company_policy') { |b| b.assign_attributes(name: 'Reg', kind: 'company_policy') }
  end
  let(:manual_bucket) do
    Bucket.find_or_create_by!(slug: 'product_manual') { |b| b.assign_attributes(name: 'Man', kind: 'product_manual') }
  end
  let(:vec) { embedder.embed_query('preavviso ferie giorni solari') }

  it 'upserts chunks and searches only eligible documents in matching bucket' do
    doc_ready = Document.create!(bucket: policy_bucket, title: 'Regolamento Eggon',
                                 original_filename: 'reg.pdf', status: 'ready', ready_at: Time.current)
    doc_pending = Document.create!(bucket: manual_bucket, title: 'Manuale NEXUM',
                                   original_filename: 'man.pdf', status: 'pending')
    adapter.upsert_chunks(document: doc_ready, chunks: [
                            { ordinal: 0, content: 'Preavviso ferie di 7 giorni solari', section_path: ['Ferie'],
                              page_start: 5, page_end: 5, embedding: vec }
                          ])
    adapter.upsert_chunks(document: doc_pending, chunks: [
                            { ordinal: 0, content: 'Preavviso ferie manuale', section_path: ['Manuale'],
                              page_start: 1, page_end: 1, embedding: vec }
                          ])

    hits = adapter.search(query_embedding: vec, bucket_kinds: ['company_policy'])
    expect(hits.size).to eq(1)
    expect(hits.first.dig(:citation, :source_kind)).to eq('company_policy')
  end

  it 'immediately excludes retired documents and retired buckets (RF-036)' do
    retired_doc = Document.create!(bucket: policy_bucket, title: 'Vecchio Regolamento', original_filename: 'old.pdf',
                                   status: 'ready', retired_at: Time.current)
    adapter.upsert_chunks(document: retired_doc, chunks: [
                            { ordinal: 0, content: 'Preavviso ferie', section_path: ['Ferie'], embedding: vec }
                          ])
    expect(adapter.search(query_embedding: vec, bucket_kinds: ['company_policy'])).to be_empty

    active_doc = Document.create!(bucket: manual_bucket, title: 'Manuale', original_filename: 'm.pdf', status: 'ready')
    adapter.upsert_chunks(document: active_doc, chunks: [
                            { ordinal: 0, content: 'Manuale ferie', section_path: ['Uso'], embedding: vec }
                          ])
    manual_bucket.update!(retired_at: Time.current)
    expect(adapter.search(query_embedding: vec, bucket_kinds: ['product_manual'])).to be_empty
  end
end
