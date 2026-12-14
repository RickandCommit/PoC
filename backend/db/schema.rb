# This file is auto-generated from the current state of the database. Instead
# of editing this file, please use the migrations feature of Active Record to
# incrementally modify your database, and then regenerate this schema definition.
#
# This file is the source Rails uses to define your schema when running `bin/rails
# db:schema:load`. When creating a new database, `bin/rails db:schema:load` tends to
# be faster and is potentially less error prone than running all of your
# migrations from scratch. Old migrations may fail to apply correctly if those
# migrations use external dependencies or application code.
#
# It's strongly recommended that you check this file into your version control system.

ActiveRecord::Schema[8.0].define(version: 2026_12_14_000006) do
  # These are extensions that must be enabled in order to support this database
  enable_extension "pg_catalog.plpgsql"
  enable_extension "pgcrypto"
  enable_extension "vector"

  create_table "active_storage_attachments", force: :cascade do |t|
    t.string "name", null: false
    t.string "record_type", null: false
    t.bigint "record_id", null: false
    t.bigint "blob_id", null: false
    t.datetime "created_at", null: false
    t.index ["blob_id"], name: "index_active_storage_attachments_on_blob_id"
    t.index ["record_type", "record_id", "name", "blob_id"], name: "index_active_storage_attachments_uniqueness", unique: true
  end

  create_table "active_storage_blobs", force: :cascade do |t|
    t.string "key", null: false
    t.string "filename", null: false
    t.string "content_type"
    t.text "metadata"
    t.string "service_name", null: false
    t.bigint "byte_size", null: false
    t.string "checksum"
    t.datetime "created_at", null: false
    t.index ["key"], name: "index_active_storage_blobs_on_key", unique: true
  end

  create_table "active_storage_variant_records", force: :cascade do |t|
    t.bigint "blob_id", null: false
    t.string "variation_digest", null: false
    t.index ["blob_id", "variation_digest"], name: "index_active_storage_variant_records_uniqueness", unique: true
  end

  create_table "audit_logs", force: :cascade do |t|
    t.timestamptz "occurred_at", default: -> { "now()" }, null: false
    t.uuid "chat_session_id"
    t.text "employee_ref"
    t.text "capability", null: false
    t.text "operation"
    t.text "outcome", null: false
    t.text "error_code"
    t.integer "http_status"
    t.text "x_request_id"
    t.uuid "idempotency_key"
    t.jsonb "details", default: {}, null: false
    t.index ["chat_session_id"], name: "index_audit_logs_on_chat_session_id"
    t.index ["occurred_at"], name: "idx_audit_time"
  end

  create_table "buckets", force: :cascade do |t|
    t.text "slug", null: false
    t.text "name", null: false
    t.text "kind", null: false
    t.text "description"
    t.timestamptz "retired_at"
    t.timestamptz "created_at", default: -> { "now()" }, null: false
    t.index ["slug"], name: "index_buckets_on_slug", unique: true
    t.check_constraint "kind = ANY (ARRAY['company_policy'::text, 'product_manual'::text])", name: "chk_buckets_kind"
  end

  create_table "chat_sessions", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.text "employee_ref", null: false
    t.text "role", default: "employee", null: false
    t.text "time_zone", default: "Europe/Rome", null: false
    t.text "status", default: "active", null: false
    t.timestamptz "started_at", default: -> { "now()" }, null: false
    t.timestamptz "closed_at"
    t.check_constraint "role = ANY (ARRAY['employee'::text, 'admin'::text])", name: "chk_chat_sessions_role"
    t.check_constraint "status = ANY (ARRAY['active'::text, 'closed'::text])", name: "chk_chat_sessions_status"
  end

  create_table "document_chunks", force: :cascade do |t|
    t.bigint "document_id", null: false
    t.integer "ordinal", null: false
    t.text "content", null: false
    t.text "section_path", default: [], null: false, array: true
    t.integer "page_start"
    t.integer "page_end"
    t.integer "token_count"
    t.jsonb "metadata", default: {}, null: false
    t.vector "embedding", limit: 1024, null: false
    t.virtual "content_tsv", type: :tsvector, as: "to_tsvector('italian'::regconfig, content)", stored: true
    t.timestamptz "created_at", default: -> { "now()" }, null: false
    t.index ["content_tsv"], name: "idx_chunks_tsv", using: :gin
    t.index ["document_id", "ordinal"], name: "index_document_chunks_on_document_id_and_ordinal", unique: true
    t.index ["document_id"], name: "index_document_chunks_on_document_id"
    t.index ["embedding"], name: "idx_chunks_embedding_hnsw", opclass: :vector_cosine_ops, using: :hnsw
  end

  create_table "documents", force: :cascade do |t|
    t.bigint "bucket_id", null: false
    t.text "title", null: false
    t.text "original_filename", null: false
    t.integer "version", default: 1, null: false
    t.bigint "supersedes_id"
    t.text "status", default: "pending", null: false
    t.timestamptz "retired_at"
    t.text "checksum"
    t.bigint "byte_size"
    t.integer "page_count"
    t.text "docling_task_id"
    t.text "converted_markdown"
    t.text "error_code"
    t.text "error_message"
    t.text "error_detail"
    t.text "embedding_model"
    t.integer "embedding_dimensions"
    t.integer "embedding_tokens"
    t.text "uploaded_by"
    t.timestamptz "processing_started_at"
    t.timestamptz "ready_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["bucket_id", "status"], name: "idx_documents_bucket_status"
    t.index ["bucket_id"], name: "index_documents_on_bucket_id"
    t.index ["supersedes_id"], name: "index_documents_on_supersedes_id"
    t.check_constraint "status = ANY (ARRAY['pending'::text, 'processing'::text, 'ready'::text, 'failed'::text])", name: "chk_documents_status"
  end

  create_table "leave_drafts", id: :uuid, default: -> { "gen_random_uuid()" }, force: :cascade do |t|
    t.uuid "chat_session_id", null: false
    t.text "status", default: "collecting", null: false
    t.jsonb "payload", default: {}, null: false
    t.text "payload_hash"
    t.text "preview_digest"
    t.jsonb "preview_snapshot", default: {}, null: false
    t.uuid "idempotency_key"
    t.timestamptz "first_sent_at"
    t.uuid "nexum_request_id"
    t.text "nexum_status"
    t.timestamptz "confirmed_at"
    t.timestamptz "created_at", default: -> { "now()" }, null: false
    t.index ["chat_session_id"], name: "index_leave_drafts_on_chat_session_id"
    t.index ["idempotency_key"], name: "idx_drafts_idem", unique: true, where: "(idempotency_key IS NOT NULL)"
    t.check_constraint "(payload ->> 'notes'::text) IS NULL OR char_length(payload ->> 'notes'::text) <= 255", name: "chk_leave_drafts_notes_length"
    t.check_constraint "status = ANY (ARRAY['collecting'::text, 'awaiting_confirmation'::text, 'confirmed'::text, 'submitted'::text, 'failed'::text, 'cancelled'::text])", name: "chk_leave_drafts_status"
  end

  create_table "messages", force: :cascade do |t|
    t.uuid "chat_session_id", null: false
    t.text "role", null: false
    t.text "kind"
    t.text "content", null: false
    t.jsonb "payload", default: {}, null: false
    t.text "model_id"
    t.integer "input_tokens"
    t.integer "output_tokens"
    t.timestamptz "created_at", default: -> { "now()" }, null: false
    t.index ["chat_session_id", "id"], name: "idx_messages_session"
    t.index ["chat_session_id"], name: "index_messages_on_chat_session_id"
    t.check_constraint "role = ANY (ARRAY['user'::text, 'assistant'::text, 'tool'::text])", name: "chk_messages_role"
  end

  create_table "solid_queue_batch_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.bigint "batch_id", null: false
    t.datetime "created_at", null: false
    t.index ["batch_id"], name: "index_solid_queue_batch_executions_on_batch_id"
    t.index ["job_id"], name: "index_solid_queue_batch_executions_on_job_id", unique: true
  end

  create_table "solid_queue_batches", force: :cascade do |t|
    t.string "active_job_batch_id"
    t.string "description"
    t.text "on_finish"
    t.text "on_success"
    t.text "on_failure"
    t.text "metadata"
    t.integer "total_jobs", default: 0, null: false
    t.integer "completed_jobs", default: 0, null: false
    t.integer "failed_jobs", default: 0, null: false
    t.datetime "enqueued_at"
    t.datetime "finished_at"
    t.datetime "failed_at"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["active_job_batch_id"], name: "index_solid_queue_batches_on_active_job_batch_id", unique: true
    t.index ["finished_at"], name: "index_solid_queue_batches_on_finished_at"
  end

  create_table "solid_queue_blocked_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.string "concurrency_key", null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.index ["concurrency_key", "priority", "job_id"], name: "index_solid_queue_blocked_executions_for_release"
    t.index ["expires_at", "concurrency_key"], name: "index_solid_queue_blocked_executions_for_maintenance"
    t.index ["job_id"], name: "index_solid_queue_blocked_executions_on_job_id", unique: true
  end

  create_table "solid_queue_claimed_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.bigint "process_id"
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_claimed_executions_on_job_id", unique: true
    t.index ["process_id", "job_id"], name: "index_solid_queue_claimed_executions_on_process_id_and_job_id"
  end

  create_table "solid_queue_failed_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.text "error"
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_failed_executions_on_job_id", unique: true
  end

  create_table "solid_queue_jobs", force: :cascade do |t|
    t.string "queue_name", null: false
    t.string "class_name", null: false
    t.text "arguments"
    t.integer "priority", default: 0, null: false
    t.string "active_job_id"
    t.datetime "scheduled_at"
    t.datetime "finished_at"
    t.string "concurrency_key"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.bigint "batch_id"
    t.index ["active_job_id"], name: "index_solid_queue_jobs_on_active_job_id"
    t.index ["batch_id"], name: "index_solid_queue_jobs_on_batch_id"
    t.index ["class_name"], name: "index_solid_queue_jobs_on_class_name"
    t.index ["finished_at"], name: "index_solid_queue_jobs_on_finished_at"
    t.index ["queue_name", "finished_at"], name: "index_solid_queue_jobs_for_filtering"
    t.index ["scheduled_at", "finished_at"], name: "index_solid_queue_jobs_for_alerting"
  end

  create_table "solid_queue_pauses", force: :cascade do |t|
    t.string "queue_name", null: false
    t.datetime "created_at", null: false
    t.index ["queue_name"], name: "index_solid_queue_pauses_on_queue_name", unique: true
  end

  create_table "solid_queue_processes", force: :cascade do |t|
    t.string "kind", null: false
    t.datetime "last_heartbeat_at", null: false
    t.bigint "supervisor_id"
    t.integer "pid", null: false
    t.string "hostname"
    t.text "metadata"
    t.datetime "created_at", null: false
    t.string "name", null: false
    t.index ["last_heartbeat_at"], name: "index_solid_queue_processes_on_last_heartbeat_at"
    t.index ["name", "supervisor_id"], name: "index_solid_queue_processes_on_name_and_supervisor_id", unique: true
    t.index ["supervisor_id"], name: "index_solid_queue_processes_on_supervisor_id"
  end

  create_table "solid_queue_ready_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_ready_executions_on_job_id", unique: true
    t.index ["priority", "job_id"], name: "index_solid_queue_poll_all"
    t.index ["queue_name", "priority", "job_id"], name: "index_solid_queue_poll_by_queue"
  end

  create_table "solid_queue_recurring_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "task_key", null: false
    t.datetime "run_at", null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_recurring_executions_on_job_id", unique: true
    t.index ["task_key", "run_at"], name: "index_solid_queue_recurring_executions_on_task_key_and_run_at", unique: true
  end

  create_table "solid_queue_recurring_tasks", force: :cascade do |t|
    t.string "key", null: false
    t.string "schedule", null: false
    t.string "command", limit: 2048
    t.string "class_name"
    t.text "arguments"
    t.string "queue_name"
    t.integer "priority", default: 0
    t.boolean "static", default: true, null: false
    t.text "description"
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["key"], name: "index_solid_queue_recurring_tasks_on_key", unique: true
    t.index ["static"], name: "index_solid_queue_recurring_tasks_on_static"
  end

  create_table "solid_queue_scheduled_executions", force: :cascade do |t|
    t.bigint "job_id", null: false
    t.string "queue_name", null: false
    t.integer "priority", default: 0, null: false
    t.datetime "scheduled_at", null: false
    t.datetime "created_at", null: false
    t.index ["job_id"], name: "index_solid_queue_scheduled_executions_on_job_id", unique: true
    t.index ["scheduled_at", "priority", "job_id"], name: "index_solid_queue_dispatch_all"
  end

  create_table "solid_queue_semaphores", force: :cascade do |t|
    t.string "key", null: false
    t.integer "value", default: 1, null: false
    t.datetime "expires_at", null: false
    t.datetime "created_at", null: false
    t.datetime "updated_at", null: false
    t.index ["expires_at"], name: "index_solid_queue_semaphores_on_expires_at"
    t.index ["key", "value"], name: "index_solid_queue_semaphores_on_key_and_value"
    t.index ["key"], name: "index_solid_queue_semaphores_on_key", unique: true
  end

  add_foreign_key "active_storage_attachments", "active_storage_blobs", column: "blob_id"
  add_foreign_key "active_storage_variant_records", "active_storage_blobs", column: "blob_id"
  add_foreign_key "audit_logs", "chat_sessions"
  add_foreign_key "document_chunks", "documents"
  add_foreign_key "documents", "buckets"
  add_foreign_key "documents", "documents", column: "supersedes_id"
  add_foreign_key "leave_drafts", "chat_sessions"
  add_foreign_key "messages", "chat_sessions"
  add_foreign_key "solid_queue_batch_executions", "solid_queue_batches", column: "batch_id", on_delete: :cascade
  add_foreign_key "solid_queue_batch_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_blocked_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_claimed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_failed_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_ready_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_recurring_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
  add_foreign_key "solid_queue_scheduled_executions", "solid_queue_jobs", column: "job_id", on_delete: :cascade
end
