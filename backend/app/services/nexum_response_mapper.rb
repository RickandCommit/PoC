# frozen_string_literal: true

# Mappa le risposte NEXUM v0.8 nei DTO snake_case attesi dal frontend Angular.
class NexumResponseMapper
  WARNING_MESSAGES = {
    'overlapping_approved' => "La richiesta si sovrappone parzialmente a un'assenza già approvata.",
    'overlapping_pending' => 'La richiesta si sovrappone parzialmente a una richiesta in attesa.',
    'zero_quantity' => 'Il periodo selezionato ricade interamente in giorni non lavorativi (quantità pari a zero).'
  }.freeze

  def self.map_balances(body, x_request_id: nil)
    {
      available: true, simulated: body['simulated'] == true, reference_date: body['reference_date'],
      items: Array(body['balances']).map { |item| map_balance_item(item) }, x_request_id: x_request_id
    }
  end

  def self.map_summary(body, x_request_id: nil)
    {
      available: true, simulated: body['simulated'] == true,
      period: body['period'], items: Nexum::SummaryMapper.call(body['summary']), x_request_id: x_request_id
    }
  end

  def self.map_request(raw)
    qty = raw['quantity'] || {}
    {
      id: raw['id'].to_s, record_type: raw['record_type'], status: raw['status'], all_day: raw['all_day'],
      start_date: raw['local_start_date'], end_date: raw['local_end_date'],
      start_time: raw['local_start_time'], end_time: raw['local_end_time'],
      quantity: { hours: qty['hours'].to_f, days: qty['days'] }, notes: raw['notes']
    }
  end

  def self.map_created_request(raw)
    map_request(raw).merge(
      warnings: Array(raw['warnings']).map { |w| map_warning(w) },
      overlaps: Array(raw['overlaps']).map { |ov| map_overlap(ov) }
    )
  end

  def self.map_preview(body, draft_id:, x_request_id: nil)
    preview = body.fetch('preview')
    map_preview_dates(preview).merge(
      draft_id: draft_id, status_on_create: preview['status_on_create'],
      warnings: Array(body['warnings']).map { |w| map_warning(w) },
      overlaps: Array(body['overlaps']).map { |ov| map_overlap(ov) },
      notes: preview['notes'], preview_digest: body['preview_digest'], x_request_id: x_request_id
    )
  end

  def self.map_preview_dates(preview)
    qty = preview['quantity'] || {}
    {
      record_type: preview['record_type'], all_day: preview['all_day'],
      start_date: preview['local_start_date'], end_date: preview['local_end_date'],
      start_time: preview['local_start_time'], end_time: preview['local_end_time'],
      time_zone: preview['time_zone'], quantity: { hours: qty['hours'].to_f, days: qty['days'] }
    }
  end

  def self.map_balance_item(item)
    { type: item['type'], unit: item['unit'], accrued: item['accrued'].to_f, used: item['used'].to_f,
      approved_future: item['approved_future'].to_f, pending: item['pending'].to_f, available: item['available'].to_f }
  end

  def self.map_warning(warning)
    code = warning.is_a?(Hash) ? warning['code'].to_s : warning.to_s
    msg = warning.is_a?(Hash) ? warning['message'] : nil
    { code: code, message: msg.presence || WARNING_MESSAGES[code] || 'Segnalazione operativa sulle date selezionate.' }
  end

  def self.map_overlap(overlap)
    { record_type: overlap['record_type'], status: overlap['status'],
      start_date: overlap['local_start_date'], start_time: overlap['local_start_time'],
      end_date: overlap['local_end_date'], end_time: overlap['local_end_time'] }
  end

  private_class_method :map_preview_dates, :map_balance_item, :map_warning, :map_overlap
end
