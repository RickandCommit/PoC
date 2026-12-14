# frozen_string_literal: true

require 'date'

# Aggrega in modo indipendente saldi, riepilogo ed elenco completo richieste da NEXUM v0.8.
class AttendanceOverviewService
  class InvalidFilterError < StandardError
    attr_reader :code

    def initialize(code, message)
      @code = code
      super(message)
    end
  end

  MAX_RANGE_DAYS = 366

  SECTION_MESSAGES = {
    'balances_unavailable' => 'I saldi ferie e permessi non sono al momento disponibili su NEXUM.',
    'summary_unavailable' => 'Il riepilogo delle assenze non è al momento disponibile su NEXUM.',
    'attendance_profile_incomplete' => 'Il profilo presenze non è completo su NEXUM. Contatta HR.',
    'nexum_unavailable' => 'Servizio presenze NEXUM temporaneamente non raggiungibile.'
  }.freeze

  def initialize(nexum_port: NexumHttpAdapter.new, audit_logger: AuditLogger.new)
    @nexum_port = nexum_port
    @audit_logger = audit_logger
  end

  def call(employee_ref:, time_zone: 'Europe/Rome', filters: {})
    norm = normalize_filters(filters)
    { as_of_date: Date.current.iso8601, time_zone: time_zone,
      balances: safe_section('attendance.balances') do
        @nexum_port.fetch_balances(employee_ref: employee_ref, year: norm[:year])
      end,
      summary: fetch_summary_section(employee_ref, norm),
      requests: fetch_requests_section(employee_ref, norm) }
  end

  private

  def fetch_summary_section(employee_ref, norm)
    params = norm.slice(:from, :to, :record_type).compact_blank
    safe_section('attendance.summary') { @nexum_port.fetch_summary(employee_ref: employee_ref, **params) }
  end

  def fetch_requests_section(employee_ref, norm)
    params = norm.slice(:from, :to, :status, :record_type).compact_blank
    safe_section('attendance.requests') { @nexum_port.list_requests(employee_ref: employee_ref, **params) }
  end

  def normalize_filters(filters)
    from_str = filters[:from].presence
    to_str = filters[:to].presence
    validate_date_range!(from_str, to_str) if from_str || to_str
    year = filters[:year].presence&.to_i
    { year: year, from: from_str || (year ? "#{year}-01-01" : nil), to: to_str || (year ? "#{year}-12-31" : nil),
      status: filters[:status].presence, record_type: filters[:record_type].presence }
  end

  def validate_date_range!(from_str, to_str)
    if from_str.blank? || to_str.blank?
      raise InvalidFilterError.new('invalid_date',
                                   'Specificare entrambe le date from e to.')
    end

    ensure_range_bounds!(Date.iso8601(from_str), Date.iso8601(to_str))
  rescue Date::Error
    raise InvalidFilterError.new('invalid_date', 'Formato data non valido: usare YYYY-MM-DD.')
  end

  def ensure_range_bounds!(from_date, to_date)
    if to_date < from_date
      raise InvalidFilterError.new('invalid_date',
                                   'La data di fine deve essere successiva o uguale a quella di inizio.')
    end
    return unless (to_date - from_date).to_i > MAX_RANGE_DAYS

    raise InvalidFilterError.new('range_too_wide', "L'intervallo massimo consentito è di #{MAX_RANGE_DAYS} giorni.")
  end

  def safe_section(operation)
    result = yield
    outcome = result[:available] ? 'success' : 'abstained'
    @audit_logger.record(capability: 'personal_data', operation: operation, outcome: outcome,
                         error_code: result[:reason], x_request_id: result[:x_request_id])
    enrich_unavailable(result)
  rescue Nexum::ApiError => e
    handle_section_error(operation, e.code, e.http_status, e.x_request_id)
  rescue Nexum::UnavailableError
    handle_section_error(operation, 'nexum_unavailable', 503, nil)
  end

  def handle_section_error(operation, code, status, x_request_id)
    log_failure(operation, code, status, x_request_id)
    unavailable_payload(code)
  end

  def enrich_unavailable(result)
    clean = result.except(:x_request_id)
    return clean if clean[:available]

    clean.merge(unavailable_message: SECTION_MESSAGES[clean[:reason]] || 'Dato non disponibile su NEXUM.')
  end

  def unavailable_payload(reason)
    { available: false, simulated: false, reason: reason,
      unavailable_message: SECTION_MESSAGES[reason] || 'Sezione temporaneamente non disponibile.', items: [] }
  end

  def log_failure(operation, code, status, x_request_id)
    @audit_logger.record(capability: 'personal_data', operation: operation, outcome: 'error',
                         error_code: code, http_status: status, x_request_id: x_request_id)
  end
end
