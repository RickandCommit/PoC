# frozen_string_literal: true

class DocumentChunk < ApplicationRecord
  belongs_to :document

  has_neighbors :embedding

  # Filtro di eleggibilita al retrieval (architettura_poc.md §1.3):
  # il chunk e consultabile solo se documento e bucket non sono ritirati e status = 'ready'.
  scope :eligible, lambda {
    joins(document: :bucket)
      .where(documents: { status: 'ready', retired_at: nil })
      .where(buckets: { retired_at: nil })
  }

  validates :ordinal, presence: true, numericality: { greater_than_or_equal_to: 0 }
  validates :content, presence: true
end
