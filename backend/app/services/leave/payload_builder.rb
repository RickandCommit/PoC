# frozen_string_literal: true

require 'digest'

module Leave
  # Normalizza i parametri locali in entrata e costruisce i payload per NEXUM v0.8 con offset TZInfo.
  class PayloadBuilder
    def self.canonical_hash(payload)
      normalized = payload.deep_stringify_keys.sort.to_h
      Digest::SHA256.hexdigest(normalized.to_json)
    end

    def normalize(params)
      all_day = all_day_value?(params[:all_day])
      {
        record_type: params[:record_type].to_s, all_day: all_day,
        start_date: params[:start_date].to_s, end_date: params[:end_date].to_s,
        start_time: all_day ? nil : params[:start_time].presence,
        end_time: all_day ? nil : params[:end_time].presence,
        notes: params[:notes].presence&.strip
      }
    end

    def nexum_payload(normalized, time_zone, preview_digest: nil)
      base = {
        record_type: normalized[:record_type], all_day: normalized[:all_day],
        time_start: format_bound(normalized[:start_date], normalized[:start_time], normalized[:all_day], time_zone),
        time_end: format_bound(normalized[:end_date], normalized[:end_time], normalized[:all_day], time_zone),
        notes: normalized[:notes]
      }.compact
      preview_digest.present? ? base.merge(preview_digest: preview_digest) : base
    end

    private

    def all_day_value?(value)
      !ActiveModel::Type::Boolean.new.cast(value).equal?(false)
    end

    def format_bound(date_str, time_str, all_day, time_zone)
      return date_str if all_day

      tz = ActiveSupport::TimeZone[time_zone] || ActiveSupport::TimeZone['Europe/Rome']
      tz.parse("#{date_str} #{time_str}").iso8601
    end
  end
end
