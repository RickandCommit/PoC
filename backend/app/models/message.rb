# frozen_string_literal: true

class Message < ApplicationRecord
  ROLES = %w[user assistant tool].freeze
  KINDS = %w[
    rag
    abstention
    balances
    leave_preview
    policy_denied
    clarification
    requests
    info
  ].freeze

  belongs_to :chat_session

  validates :role, inclusion: { in: ROLES }
  validates :kind, inclusion: { in: KINDS }, allow_nil: true
  validates :content, presence: true
end
