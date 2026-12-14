# frozen_string_literal: true

class Document < ApplicationRecord
  STATUSES = %w[pending processing ready failed].freeze

  belongs_to :bucket
  belongs_to :supersedes, class_name: 'Document', optional: true
  has_many :document_chunks, dependent: :destroy
  has_one_attached :file

  scope :consultable, lambda {
    joins(:bucket).where(status: 'ready', retired_at: nil).where(buckets: { retired_at: nil })
  }

  validates :title, :original_filename, presence: true
  validates :status, inclusion: { in: STATUSES }
  validates :version, numericality: { greater_than: 0 }

  after_create_commit :enqueue_conversion, if: -> { file.attached? && status == 'pending' }

  # Stato calcolato esposto a GET /api/v1/backoffice/documents (architettura_poc.md §4.7).
  def availability
    return 'retired' if retired_at.present? || bucket&.retired_at.present?
    return 'consultable' if status == 'ready'

    'not_consultable'
  end

  def start_processing!
    now = Time.current
    # rubocop:disable-next Rails/SkipsModelValidations
    updated = self.class.where(id: id, status: 'pending')
                  .update_all(status: 'processing', processing_started_at: now, updated_at: now)
    reload if updated.positive?
    self
  end

  def mark_failed!(error_code, message, detail: nil)
    update!(
      status: 'failed',
      error_code: error_code,
      error_message: message,
      error_detail: detail
    )
  end

  private

  def enqueue_conversion
    Documents::ConvertJob.perform_later(self)
  end
end
