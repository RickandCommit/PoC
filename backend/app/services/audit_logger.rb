# frozen_string_literal: true

# Tracciamento operazioni su tabella `audit_logs`, fonti usate e chiamate NEXUM (`X-Request-Id`, `idempotency_key`).
class AuditLogger
  REDACTED_KEYS = %w[
    token access_token refresh_token client_secret authorization
    password secret api_key aws_secret_access_key aws_access_key_id
  ].freeze

  INPUT_COST_PER_TOKEN = 0.0000008
  OUTPUT_COST_PER_TOKEN = 0.000004

  def record(capability:, outcome:, operation: nil, **attrs)
    sanitized_details = enrich_cost(sanitize_value(attrs[:details] || {}), attrs)
    log_entry = persist_audit_log(capability, operation, outcome, attrs, sanitized_details)
    Rails.logger.info do
      "[AuditLogger] id=#{log_entry&.id} capability=#{capability} operation=#{operation} outcome=#{outcome}"
    end
    { id: log_entry&.id, capability: capability, operation: operation, outcome: outcome, details: sanitized_details }
  end

  private

  def persist_audit_log(capability, operation, outcome, attrs, sanitized_details)
    AuditLog.create!(
      attrs.slice(:chat_session_id, :employee_ref, :error_code, :http_status, :x_request_id, :idempotency_key)
           .merge(capability: capability, operation: operation, outcome: outcome, details: sanitized_details)
    )
  rescue ActiveRecord::ActiveRecordError => e
    Rails.logger.warn { "[AuditLogger] persist skipped: #{e.class}" }
    nil
  end

  def enrich_cost(details, attrs)
    in_tok = attrs[:input_tokens].to_i
    out_tok = attrs[:output_tokens].to_i
    return details if in_tok.zero? && out_tok.zero?

    cost = (in_tok * INPUT_COST_PER_TOKEN) + (out_tok * OUTPUT_COST_PER_TOKEN)
    details.merge('input_tokens' => in_tok, 'output_tokens' => out_tok, 'estimated_cost_usd' => cost.round(6))
  end

  def sanitize_value(value)
    case value
    when Hash
      value.each_with_object({}) do |(k, v), clean|
        clean[k] = REDACTED_KEYS.include?(k.to_s.downcase) ? '[REDACTED]' : sanitize_value(v)
      end
    when Array then value.map { |item| sanitize_value(item) }
    else value
    end
  end
end
