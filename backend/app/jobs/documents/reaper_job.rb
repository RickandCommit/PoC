# frozen_string_literal: true

module Documents
  # Job ricorrente di sicurezza (config/recurring.yml): porta a `failed` i documenti
  # bloccati in `processing` oltre la soglia di 30 minuti (architettura_poc.md §2.2).
  class ReaperJob < ApplicationJob
    queue_as :ingestion

    STUCK_THRESHOLD = 30.minutes

    def perform
      cutoff = STUCK_THRESHOLD.ago
      # rubocop:disable-next Rails/SkipsModelValidations
      count = Document.where(status: 'processing', processing_started_at: ...cutoff).update_all(
        status: 'failed',
        error_code: 'processing_timeout',
        error_message: 'Elaborazione interrotta per timeout. Ricaricare il documento.',
        updated_at: Time.current
      )
      Rails.logger.info { "[Documents::ReaperJob] reaped=#{count} threshold=#{STUCK_THRESHOLD.inspect}" }
    end
  end
end
