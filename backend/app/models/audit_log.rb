# frozen_string_literal: true

class AuditLog < ApplicationRecord
  CAPABILITIES = %w[
    company_knowledge
    product_knowledge
    personal_data
    request_submission
    backoffice
  ].freeze
  OUTCOMES = %w[success abstained rejected error].freeze

  # ATTENZIONE: non salvare mai token OAuth, client_secret o segreti in questo modello.
  belongs_to :chat_session, optional: true

  validates :capability, inclusion: { in: CAPABILITIES }
  validates :outcome, inclusion: { in: OUTCOMES }
end
