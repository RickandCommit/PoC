# frozen_string_literal: true

class ChatSession < ApplicationRecord
  ROLES = %w[employee admin].freeze
  STATUSES = %w[active closed].freeze

  has_many :messages, dependent: :destroy
  has_many :leave_drafts, dependent: :destroy
  has_many :audit_logs, dependent: :nullify

  scope :active, -> { where(status: 'active') }

  validates :employee_ref, :time_zone, presence: true
  validates :role, inclusion: { in: ROLES }
  validates :status, inclusion: { in: STATUSES }
end
