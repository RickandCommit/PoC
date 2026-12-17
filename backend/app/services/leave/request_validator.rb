# frozen_string_literal: true

require 'date'

module Leave
  # Validatore sintattico e di dominio sui campi richiesta (date, orari, note <= 255).
  class RequestValidator
    MAX_NOTES_LENGTH = 255
    ALLOWED_TYPES = %w[vacation time_off sick_leave overtime].freeze
    CONTROL_CHARS_EXCEPT_NEWLINE = /[\x00-\x09\x0B-\x1F\x7F]/

    def call(attrs)
      errors = {}
      rt = attrs[:record_type].to_s
      all_day = attrs.fetch(:all_day, true)
      errors['record_type'] = 'Tipologia non valida.' unless ALLOWED_TYPES.include?(rt)
      validate_dates(errors, attrs[:start_date], attrs[:end_date])
      validate_times(errors, attrs) unless all_day
      validate_notes(errors, rt, attrs[:notes])
      validate_type_all_day(errors, rt, all_day)
      errors
    end

    def parse_date(value)
      return value if value.is_a?(Date)
      return nil unless value.to_s.match?(/\A\d{4}-\d{2}-\d{2}\z/)

      Date.iso8601(value.to_s)
    rescue Date::Error
      nil
    end

    private

    def validate_dates(errors, start_date, end_date)
      s_date = parse_date(start_date)
      e_date = parse_date(end_date)
      errors['start_date'] = 'Data di inizio non valida (YYYY-MM-DD).' unless s_date
      errors['end_date'] = 'Data di fine non valida (YYYY-MM-DD).' unless e_date
      return unless s_date && e_date && e_date < s_date

      errors['end_date'] = 'La data di fine deve essere successiva o uguale a quella di inizio.'
    end

    def validate_times(errors, attrs)
      s_ok = valid_hhmm?(attrs[:start_time])
      e_ok = valid_hhmm?(attrs[:end_time])
      errors['start_time'] = 'Ora di inizio obbligatoria (HH:MM).' unless s_ok
      errors['end_time'] = 'Ora di fine obbligatoria (HH:MM).' unless e_ok
      return unless s_ok && e_ok && attrs[:start_date].to_s == attrs[:end_date].to_s
      return unless attrs[:end_time] <= attrs[:start_time]

      errors['end_time'] = "L'orario di fine deve essere successivo a quello di inizio."
    end

    def validate_notes(errors, record_type, notes)
      if record_type == 'sick_leave' && notes.to_s.strip.empty?
        errors['notes'] = 'La nota è obbligatoria per le richieste di malattia.'
      end
      return if notes.nil?

      errors['notes'] = "La nota non può superare #{MAX_NOTES_LENGTH} caratteri." if notes.length > MAX_NOTES_LENGTH
      return unless notes.match?(CONTROL_CHARS_EXCEPT_NEWLINE)

      errors['notes'] = 'La nota contiene caratteri di controllo non consentiti.'
    end

    def validate_type_all_day(errors, record_type, all_day)
      errors['all_day'] = 'La malattia richiede la giornata intera.' if record_type == 'sick_leave' && !all_day
      errors['all_day'] = 'Lo straordinario non può essere a giornata intera.' if record_type == 'overtime' && all_day
    end

    def valid_hhmm?(value)
      value.to_s.match?(/\A([01]\d|2[0-3]):[0-5]\d\z/)
    end
  end
end
