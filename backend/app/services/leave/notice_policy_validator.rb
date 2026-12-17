# frozen_string_literal: true

module Leave
  # Validatore deterministico delle regole di preavviso aziendali Eggon (UC6.5 / RF-046).
  class NoticePolicyValidator
    SHORT_NOTICE_DAYS = 7
    LONG_NOTICE_DAYS = 30
    SHORT_VACATION_MAX_DAYS = 2

    def initialize(request_validator: Leave::RequestValidator.new)
      @request_validator = request_validator
    end

    def validate(**params)
      attrs = { all_day: true }.merge(params)
      fields = @request_validator.call(attrs)
      return invalid_result(fields) if fields.any?

      check_notice_policy(
        attrs[:record_type].to_s,
        @request_validator.parse_date(attrs[:start_date]),
        @request_validator.parse_date(attrs[:end_date]),
        attrs[:reference_date] || Date.current
      )
    end

    private

    def check_notice_policy(record_type, start_date, end_date, reference_date)
      return allowed_result unless %w[vacation time_off].include?(record_type)

      notice_days = (start_date - reference_date).to_i
      required_days, rule = required_notice(record_type, start_date, end_date)
      return allowed_result if notice_days >= required_days

      denied_result(rule: rule, required_days: required_days, notice_days: notice_days)
    end

    def required_notice(record_type, start_date, end_date)
      return [SHORT_NOTICE_DAYS, 'notice_7_days'] if record_type == 'time_off'

      working_days = (start_date..end_date).count { |day| (1..5).include?(day.cwday) }
      effective_days = working_days.positive? ? working_days : (end_date - start_date).to_i + 1
      if effective_days <= SHORT_VACATION_MAX_DAYS
        [SHORT_NOTICE_DAYS,
         'notice_7_days']
      else
        [LONG_NOTICE_DAYS, 'notice_30_days']
      end
    end

    def invalid_result(fields)
      { allowed: false, code: 'validation_failed', fields: fields,
        message: 'Alcuni dati della richiesta non sono validi.' }
    end

    def allowed_result
      { allowed: true, code: nil, rule: nil, message: nil, citation: nil }
    end

    def denied_result(rule:, required_days:, notice_days:)
      {
        allowed: false, code: 'policy_denied', rule: rule,
        message: "Preavviso insufficiente (#{[notice_days, 0].max} giorni rilevati): " \
                 "il regolamento Eggon richiede almeno #{required_days} giorni solari di preavviso.",
        citation: policy_citation
      }
    end

    def policy_citation
      doc = Document.consultable.joins(:bucket).where(buckets: { kind: 'company_policy' }).order(version: :desc).first
      {
        document_id: doc&.id&.to_s || 'regolamento-eggon',
        title: doc&.title || 'Regolamento aziendale Eggon',
        version: doc&.version || 1,
        section: 'Ferie e permessi', page_start: 5, page_end: 5, source_kind: 'company_policy'
      }
    end
  end
end
