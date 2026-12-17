# frozen_string_literal: true

class CreateChatAndLeaveTables < ActiveRecord::Migration[8.0]
  def change
    create_chat_sessions_table
    create_messages_table
    create_leave_drafts_table
    create_audit_logs_table
  end

  private

  # rubocop:disable Rails/CreateTableWithTimestamps
  def create_chat_sessions_table
    create_table :chat_sessions, id: :uuid, default: -> { 'gen_random_uuid()' } do |t|
      t.text :employee_ref, null: false
      t.text :role, null: false, default: 'employee'
      t.text :time_zone, null: false, default: 'Europe/Rome'
      t.text :status, null: false, default: 'active'
      t.timestamptz :started_at, null: false, default: -> { 'now()' }
      t.timestamptz :closed_at

      t.check_constraint "role IN ('employee', 'admin')", name: 'chk_chat_sessions_role'
      t.check_constraint "status IN ('active', 'closed')", name: 'chk_chat_sessions_status'
    end
  end

  def create_messages_table
    create_table :messages do |t|
      t.references :chat_session, type: :uuid, null: false, foreign_key: true
      t.text :role, null: false
      t.text :kind
      t.text :content, null: false
      t.jsonb :payload, null: false, default: {}
      t.text :model_id
      t.integer :input_tokens
      t.integer :output_tokens
      t.timestamptz :created_at, null: false, default: -> { 'now()' }

      t.index %i[chat_session_id id], name: 'idx_messages_session'
      t.check_constraint "role IN ('user', 'assistant', 'tool')", name: 'chk_messages_role'
    end
  end

  def create_leave_drafts_table
    create_table :leave_drafts, id: :uuid, default: -> { 'gen_random_uuid()' } do |t|
      t.references :chat_session, type: :uuid, null: false, foreign_key: true
      t.text :status, null: false, default: 'collecting'
      t.jsonb :payload, null: false, default: {}
      t.text :payload_hash
      t.text :preview_digest
      t.jsonb :preview_snapshot, null: false, default: {}
      t.uuid :idempotency_key
      t.timestamptz :first_sent_at
      t.uuid :nexum_request_id
      t.text :nexum_status
      t.timestamptz :confirmed_at
      t.timestamptz :created_at, null: false, default: -> { 'now()' }

      t.index :idempotency_key, unique: true, where: 'idempotency_key IS NOT NULL', name: 'idx_drafts_idem'
      t.check_constraint(
        "status IN ('collecting', 'awaiting_confirmation', 'confirmed', 'submitted', 'failed', 'cancelled')",
        name: 'chk_leave_drafts_status'
      )
      t.check_constraint(
        "payload->>'notes' IS NULL OR char_length(payload->>'notes') <= 255",
        name: 'chk_leave_drafts_notes_length'
      )
    end
  end

  def create_audit_logs_table
    create_table :audit_logs do |t|
      t.timestamptz :occurred_at, null: false, default: -> { 'now()' }
      t.references :chat_session, type: :uuid, foreign_key: true
      t.text :employee_ref
      t.text :capability, null: false
      t.text :operation
      t.text :outcome, null: false
      t.text :error_code
      t.integer :http_status
      t.text :x_request_id
      t.uuid :idempotency_key
      t.jsonb :details, null: false, default: {}

      t.index :occurred_at, name: 'idx_audit_time'
    end
  end
  # rubocop:enable Rails/CreateTableWithTimestamps
end
