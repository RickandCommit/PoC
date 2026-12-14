# frozen_string_literal: true

class LeaveDraft < ApplicationRecord
  STATUSES = %w[
    collecting
    awaiting_confirmation
    confirmed
    submitted
    failed
    cancelled
  ].freeze

  belongs_to :chat_session

  validates :status, inclusion: { in: STATUSES }
  validates :idempotency_key, uniqueness: true, allow_nil: true
end
