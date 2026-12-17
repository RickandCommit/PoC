# frozen_string_literal: true

# Adapter per PostgreSQL + pgvector (gem `neighbor`, indice HNSW su vector(1024)).
class PgvectorAdapter
  include Ports::VectorStorePort

  DEFAULT_MIN_SIMILARITY = ENV.fetch('RAG_MIN_SIMILARITY', '0.35').to_f

  def upsert_chunks(document:, chunks:)
    return 0 if chunks.empty?

    ActiveRecord::Base.transaction do
      document.document_chunks.delete_all
      rows = chunks.map { |chunk| build_row(document, chunk) }
      # rubocop:disable-next Rails/SkipsModelValidations
      DocumentChunk.insert_all!(rows)
      rows.size
    end
  end

  def search(query_embedding:, bucket_kinds:, limit: 5, min_similarity: DEFAULT_MIN_SIMILARITY)
    candidates = DocumentChunk.eligible.includes(document: :bucket)
                              .where(buckets: { kind: Array(bucket_kinds) })
                              .nearest_neighbors(:embedding, query_embedding, distance: 'cosine').limit(limit)
    candidates.filter_map do |chunk|
      similarity = 1.0 - chunk.neighbor_distance.to_f
      if similarity >= min_similarity
        { chunk: chunk, document: chunk.document, similarity: similarity,
          citation: build_citation(chunk) }
      end
    end
  end

  private

  def build_row(document, chunk)
    {
      document_id: document.id, ordinal: chunk.fetch(:ordinal), content: chunk.fetch(:content),
      section_path: Array(chunk[:section_path]), page_start: chunk[:page_start], page_end: chunk[:page_end],
      token_count: chunk[:token_count], metadata: chunk[:metadata] || {},
      embedding: chunk.fetch(:embedding), created_at: Time.current
    }
  end

  def build_citation(chunk)
    doc = chunk.document
    {
      document_id: doc.id.to_s, title: doc.title, version: doc.version,
      section: chunk.section_path.last || 'Documento',
      page_start: chunk.page_start || 1, page_end: chunk.page_end || 1,
      source_kind: doc.bucket.kind, excerpt: chunk.content.truncate(220)
    }
  end
end
