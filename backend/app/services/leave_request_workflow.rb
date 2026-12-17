# frozen_string_literal: true

# Coordina anteprima (POST /preview), validazione preavviso, salvataggio LeaveDraft e conferma idempotente.
class LeaveRequestWorkflow
  include Leave::Errors

  def initialize(nexum_port: NexumHttpAdapter.new, policy_validator: Leave::NoticePolicyValidator.new,
                 audit_logger: AuditLogger.new)
    @nexum_port = nexum_port
    @policy_validator = policy_validator
    @audit_logger = audit_logger
    @builder = Leave::PayloadBuilder.new
    @drafts = Leave::DraftStore.new
    @error_translator = Leave::NexumErrorTranslator.new(nexum_port: nexum_port, audit_logger: audit_logger)
  end

  def preview(params, session:)
    normalized = @builder.normalize(params)
    enforce_policy!(normalized, session)
    raw = request_nexum_preview(session, normalized)
    draft = @drafts.create_awaiting!(session, normalized, raw)
    mapped = NexumResponseMapper.map_preview(raw, draft_id: draft.id).except(:x_request_id)
    draft.update!(preview_snapshot: mapped)
    record_audit(session, 'attendance.preview', 'success', x_request_id: raw['x_request_id'])
    mapped
  end

  def confirm(draft_id:, preview_digest:, idempotency_key:)
    @drafts.validate_idempotency_key!(idempotency_key)
    draft = @drafts.find_confirmable!(draft_id, idempotency_key)
    ensure_digest_matches!(draft, preview_digest)
    @drafts.lock_idempotency_key!(draft, idempotency_key)
    submit_to_nexum(draft, idempotency_key)
  end

  private

  def enforce_policy!(normalized, session)
    check = @policy_validator.validate(**normalized, reference_date: session_today(session))
    return if check[:allowed]
    raise ValidationError.new(check[:message], fields: check[:fields]) if check[:code] == 'validation_failed'

    record_audit(session, 'attendance.policy_check', 'rejected', error_code: check[:rule])
    raise PolicyDeniedError.new(message: check[:message], rule: check[:rule], citation: check[:citation])
  end

  def session_today(session)
    ActiveSupport::TimeZone[session.time_zone]&.today || Date.current
  end

  def request_nexum_preview(session, normalized)
    payload = @builder.nexum_payload(normalized, session.time_zone)
    @nexum_port.preview_request(employee_ref: session.employee_ref, payload: payload)
  rescue Nexum::ApiError => e
    @error_translator.handle!(e, session, operation: 'attendance.preview')
  rescue Nexum::UnavailableError
    record_audit(session, 'attendance.preview', 'error', error_code: 'nexum_unavailable', http_status: 503)
    raise
  end

  def ensure_digest_matches!(draft, preview_digest)
    return if @drafts.digest_matches?(draft, preview_digest)

    raise PreviewMismatchError.new(updated_preview: preview(draft.payload.deep_symbolize_keys,
                                                            session: draft.chat_session))
  end

  def submit_to_nexum(draft, idempotency_key)
    result = send_create_request(draft, idempotency_key)
    @drafts.finalize!(draft, result)
    record_create_success(draft, result, idempotency_key)
    { request: result[:request], replayed: result[:replayed], message: confirmation_message(result[:request][:status]) }
  rescue Nexum::ApiError => e
    translate_confirm_error!(e, draft, idempotency_key)
  rescue Nexum::UnavailableError
    handle_unconfirmed!(draft.chat_session, idempotency_key)
  end

  def send_create_request(draft, idempotency_key)
    session = draft.chat_session
    payload = @builder.nexum_payload(draft.payload.deep_symbolize_keys, session.time_zone,
                                     preview_digest: draft.preview_digest)
    @nexum_port.create_request(employee_ref: session.employee_ref, payload: payload, idempotency_key: idempotency_key)
  end

  def translate_confirm_error!(error, draft, idempotency_key)
    draft.update!(status: 'failed') if error.code == 'preview_mismatch'
    @error_translator.handle!(error, draft.chat_session, operation: 'attendance.create',
                                                         idempotency_key: idempotency_key) do
      preview(draft.payload.deep_symbolize_keys, session: draft.chat_session)
    end
  end

  def handle_unconfirmed!(session, idempotency_key)
    record_audit(session, 'attendance.create', 'error', error_code: 'outcome_unconfirmed',
                                                        http_status: 503, idempotency_key: idempotency_key)
    raise OutcomeUnconfirmedError, 'Non è stato possibile ricevere conferma definitiva della registrazione.'
  end

  def record_create_success(draft, result, idempotency_key)
    record_audit(draft.chat_session, 'attendance.create', 'success',
                 x_request_id: result[:x_request_id], idempotency_key: idempotency_key,
                 details: { nexum_request_id: result[:request][:id], replayed: result[:replayed] })
  end

  def confirmation_message(status)
    return 'Richiesta registrata e approvata automaticamente.' if status == 'approved'

    'Richiesta registrata: in attesa di approvazione.'
  end

  def record_audit(session, operation, outcome, **attrs)
    @audit_logger.record(chat_session_id: session.id, employee_ref: session.employee_ref,
                         capability: 'request_submission', operation: operation, outcome: outcome, **attrs)
  end
end
