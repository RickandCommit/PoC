# frozen_string_literal: true

require 'rails_helper'

RSpec.describe AuditLogger do
  it 'persists AuditLog in DB and redacts nested secrets' do
    logger = described_class.new
    res = logger.record(
      capability: 'request_submission',
      operation: 'attendance.create',
      outcome: 'success',
      x_request_id: 'xr-99',
      input_tokens: 100,
      output_tokens: 50,
      details: { auth: { access_token: 'secret-abc' }, document_id: '1' }
    )

    entry = AuditLog.find(res[:id])
    expect(entry.x_request_id).to eq('xr-99')
    expect(entry.details.dig('auth', 'access_token')).to eq('[REDACTED]')
    expect(entry.details['estimated_cost_usd']).to be > 0
  end
end
