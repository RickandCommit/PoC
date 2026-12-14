# frozen_string_literal: true

class Bucket < ApplicationRecord
  KINDS = %w[company_policy product_manual].freeze

  has_many :documents, dependent: :restrict_with_exception

  scope :active, -> { where(retired_at: nil) }

  validates :slug, presence: true, uniqueness: true
  validates :name, presence: true
  validates :kind, inclusion: { in: KINDS }
end
