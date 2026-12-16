# frozen_string_literal: true

class CreateKnowledgeBaseTables < ActiveRecord::Migration[8.0]
  def change
    create_buckets_table
    create_documents_table
    create_document_chunks_table
  end

  private

  def create_buckets_table
    # rubocop:disable-next Rails/CreateTableWithTimestamps
    create_table :buckets do |t|
      t.text :slug, null: false
      t.text :name, null: false
      t.text :kind, null: false
      t.text :description
      t.timestamptz :retired_at
      t.timestamptz :created_at, null: false, default: -> { 'now()' }

      t.index :slug, unique: true
      t.check_constraint "kind IN ('company_policy', 'product_manual')", name: 'chk_buckets_kind'
    end
  end

  def create_documents_table
    create_table :documents do |t|
      t.references :bucket, null: false, foreign_key: true
      t.text :title, null: false
      t.text :original_filename, null: false
      t.integer :version, null: false, default: 1
      t.references :supersedes, foreign_key: { to_table: :documents }
      t.text :status, null: false, default: 'pending'
      t.timestamptz :retired_at
      t.text :checksum
      t.bigint :byte_size
      t.integer :page_count
      t.text :docling_task_id
      t.text :converted_markdown
      t.text :error_code
      t.text :error_message
      t.text :error_detail
      t.text :embedding_model
      t.integer :embedding_dimensions
      t.integer :embedding_tokens
      t.text :uploaded_by
      t.timestamptz :processing_started_at
      t.timestamptz :ready_at
      t.timestamps

      t.index %i[bucket_id status], name: 'idx_documents_bucket_status'
      t.check_constraint "status IN ('pending', 'processing', 'ready', 'failed')", name: 'chk_documents_status'
    end
  end

  def create_document_chunks_table
    # rubocop:disable-next Rails/CreateTableWithTimestamps
    create_table :document_chunks do |t|
      t.references :document, null: false, foreign_key: true
      t.integer :ordinal, null: false
      t.text :content, null: false
      t.text :section_path, array: true, null: false, default: []
      t.integer :page_start
      t.integer :page_end
      t.integer :token_count
      t.jsonb :metadata, null: false, default: {}
      t.vector :embedding, limit: 1024, null: false
      t.virtual :content_tsv, type: :tsvector, as: "to_tsvector('italian', content)", stored: true
      t.timestamptz :created_at, null: false, default: -> { 'now()' }

      t.index %i[document_id ordinal], unique: true
      t.index :embedding, using: :hnsw, opclass: :vector_cosine_ops, name: 'idx_chunks_embedding_hnsw'
      t.index :content_tsv, using: :gin, name: 'idx_chunks_tsv'
    end
  end
end
