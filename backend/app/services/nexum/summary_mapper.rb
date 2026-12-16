# frozen_string_literal: true

module Nexum
  # Mappa la sezione `summary` di NEXUM v0.8 nel formato DTO Angular con etichette italiane.
  class SummaryMapper
    PAST_LABELS = {
      'vacation' => 'Ferie approvate già trascorse',
      'time_off' => 'Permessi approvati già trascorsi'
    }.freeze

    def self.call(items)
      Array(items).map { |item| map_item(item) }
    end

    def self.map_item(item)
      rt = item['record_type']
      approved = item['approved'] || {}
      {
        record_type: rt,
        approved_past: map_period(approved['past'], label: PAST_LABELS[rt] || 'Richieste approvate già trascorse'),
        approved_ongoing: map_ongoing(approved['ongoing']),
        approved_future: map_period(approved['future']),
        pending: map_pending(item['pending'] || {}),
        rejected: { requests: item.dig('rejected', 'requests').to_i }
      }
    end

    def self.map_period(bucket, label: nil)
      b = bucket || {}
      mapped = { requests: b['requests'].to_i, days: b['days'].to_i,
                 hours_full_day: b['full_day_hours'].to_f, hours_partial: b['partial_day_hours'].to_f }
      label ? mapped.merge(label: label) : mapped
    end

    def self.map_elapsed(bucket, label: nil)
      b = bucket || {}
      mapped = { days: b['days'].to_i, hours_full_day: b['full_day_hours'].to_f,
                 hours_partial: b['partial_day_hours'].to_f }
      label ? mapped.merge(label: label) : mapped
    end

    def self.map_ongoing(ongoing)
      o = ongoing || {}
      map_period(o).merge(elapsed: map_elapsed(o['elapsed'], label: 'fino a ieri'),
                          remaining: map_elapsed(o['remaining']))
    end

    def self.map_pending(pending)
      {
        past: { requests: pending.dig('past', 'requests').to_i },
        ongoing: { requests: pending.dig('ongoing', 'requests').to_i },
        future: { requests: pending.dig('future', 'requests').to_i }
      }
    end

    private_class_method :map_item, :map_period, :map_elapsed, :map_ongoing, :map_pending
  end
end
