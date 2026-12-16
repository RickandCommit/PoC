# frozen_string_literal: true

module Ports
  # Porta verso lo store vettoriale (PostgreSQL + pgvector) con filtro per eleggibilita.
  module VectorStorePort
    def upsert_chunks(document:, chunks:)
      raise NotImplementedError,
            "#{self.class}#upsert_chunks non implementato (doc=#{document.id}, chunks=#{chunks.size})"
    end

    def search(query_embedding:, bucket_kinds:, limit: 5, min_similarity: nil)
      raise NotImplementedError,
            "#{self.class}#search non implementato " \
            "(dims=#{query_embedding.size}, buckets=#{bucket_kinds}, limit=#{limit}, min=#{min_similarity})"
    end
  end
end
