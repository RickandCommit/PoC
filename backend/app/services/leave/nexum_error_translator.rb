# frozen_string_literal: true

module Leave
  # Traduce gli errori NEXUM v0.8 in eccezioni di dominio per LeaveRequestWorkflow.
  class NexumErrorTranslator
    include Leave::Errors

    MODULE_ERRORS = %w[api_exposure_disabled module_disabled module_api_disabled module_not_granted].freeze
    CONCIERGE_BUG_CODES = %w[idempotency_key_required idempotency_key_invalid idempotency_key_reused].freeze

    def initialize(nexum_port:, audit_logger:)
      @nexum_port = nexum_port
      @audit_logger = audit_logger
    end

    def handle!(error, session, operation:, idempotency_key: nil, &refresh_preview)
      @audit_logger.record(
        chat_session_id: session.id, employee_ref: session.employee_ref,
        capability: 'request_submission', operation: operation, outcome: 'error',
        error_code: error.code, http_status: error.http_status,
        x_request_id: error.x_request_id, idempotency_key: idempotency_key
      )
      raise_translated!(error, session, &refresh_preview)
    end

    private

    def raise_translated!(error, session, &)
      translated = internal_bug_error(error) ||
                   conflict_error(error, session, &) ||
                   profile_or_validation_error(error)
      raise translated if translated

      raise Nexum::UnavailableError, error.message
    end

    def internal_bug_error(error)
      return unless CONCIERGE_BUG_CODES.include?(error.code)

      Rails.logger.error do
        "[Leave::NexumErrorTranslator] Concierge bug code=#{error.code} " \
          "status=#{error.http_status} x_request_id=#{error.x_request_id}"
      end
      InternalBugError.new('Errore interno durante la gestione della richiesta.')
    end

    def conflict_error(error, session, &refresh_preview)
      if error.code == 'preview_mismatch' && refresh_preview
        return PreviewMismatchError.new(updated_preview: refresh_preview.call)
      end
      return unless error.code == 'duplicate_request'

      DuplicateRequestError.new(existing_request: fetch_existing(session.employee_ref, error.existing_request_id))
    end

    def profile_or_validation_error(error)
      return ProfileIncompleteError.new(missing: error.missing) if error.code == 'attendance_profile_incomplete'
      if MODULE_ERRORS.include?(error.code)
        return ServiceNotEnabledError.new("L'integrazione presenze non è abilitata.")
      end
      return unless error.code == 'validation_failed'

      ValidationError.new('Dati non validi per NEXUM.',
                          fields: error.errors.transform_values { |v| Array(v).join(', ') })
    end

    def fetch_existing(employee_ref, request_id)
      return nil if request_id.blank?

      @nexum_port.fetch_request(employee_ref: employee_ref, request_id: request_id).except(:x_request_id)
    rescue Nexum::Error
      nil
    end
  end
end
