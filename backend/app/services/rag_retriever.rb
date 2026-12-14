# frozen_string_literal: true

# Recupera chunk pertinenti da PostgreSQL/pgvector applicando la soglia coseno per l'astensione.
class RagRetriever
  DEFAULT_BUCKET_KINDS = %w[company_policy product_manual].freeze

  def initialize(llm_port: RubyLlmBedrockAdapter.new, vector_store_port: PgvectorAdapter.new)
    @llm_port = llm_port
    @vector_store_port = vector_store_port
  end

  def retrieve(query:, bucket_kinds: DEFAULT_BUCKET_KINDS, limit: 5)
    embedding = @llm_port.embed_query(query)
    hits = @vector_store_port.search(query_embedding: embedding, bucket_kinds: Array(bucket_kinds), limit: limit)
    {
      chunks: hits,
      citations: hits.pluck(:citation),
      abstained: hits.empty?
    }
  end
end
