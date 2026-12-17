# frozen_string_literal: true

module Documents
  # Job asincrono di pulizia testo, chunking, embedding Bedrock e attivazione atomica (§2.4).
  class IndexJob < ApplicationJob
    class EmptyContentError < StandardError; end

    queue_as :ingestion
    limits_concurrency to: 1, key: ->(document) { document.id }, duration: 30.minutes

    retry_on 'Ports::LlmPort::ThrottledError', wait: :polynomially_longer, attempts: 5

    discard_on(EmptyContentError) do |job, error|
      doc = job.arguments.first
      doc.mark_failed!('no_text_extractable', 'Il documento non contiene testo indicizzabile.', detail: error.message)
      AuditLogger.new.record(capability: 'backoffice', operation: 'document.index', outcome: 'error',
                             error_code: 'no_text_extractable', details: { document_id: doc.id })
    end

    def perform(document, llm_port: RubyLlmBedrockAdapter.new, vector_store: PgvectorAdapter.new)
      chunks = prepare_chunks(document)
      embeddings = llm_port.embed_documents(chunks.pluck(:content))
      enriched = chunks.each_with_index.map { |chunk, idx| chunk.merge(embedding: embeddings.fetch(idx)) }
      activate_document!(document, enriched, llm_port, vector_store)
      record_success(document, enriched)
    end

    private

    def prepare_chunks(document)
      cleaned = Ingestion::TextCleaner.call(document.converted_markdown)
      chunks = Ingestion::Chunker.call(cleaned)
      raise EmptyContentError, 'empty_chunks' if chunks.empty?

      chunks
    end

    def activate_document!(document, enriched_chunks, llm_port, vector_store)
      now = Time.current
      ActiveRecord::Base.transaction do
        vector_store.upsert_chunks(document: document, chunks: enriched_chunks)
        document.update!(ready_attributes(enriched_chunks, now, llm_port))
        retire_superseded!(document, now)
      end
    end

    def ready_attributes(chunks, now, llm_port)
      { status: 'ready', ready_at: now, embedding_model: llm_port.embedding_model,
        embedding_dimensions: llm_port.embedding_dimensions,
        embedding_tokens: chunks.sum { |c| c[:token_count].to_i } }
    end

    def retire_superseded!(document, now)
      return if document.supersedes_id.blank?

      # rubocop:disable-next Rails/SkipsModelValidations
      Document.where(id: document.supersedes_id, retired_at: nil).update_all(retired_at: now, updated_at: now)
    end

    def record_success(document, chunks)
      AuditLogger.new.record(capability: 'backoffice', operation: 'document.index', outcome: 'success',
                             details: { document_id: document.id, chunk_count: chunks.size })
    end
  end
end
