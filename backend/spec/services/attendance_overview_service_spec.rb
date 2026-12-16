# frozen_string_literal: true

require 'rails_helper'

RSpec.describe AttendanceOverviewService do
  let(:nexum_port) { instance_double(NexumHttpAdapter) }
  let(:service) { described_class.new(nexum_port: nexum_port) }

  it 'keeps sections independent when balances returns 501, summary 200, and requests 403/503' do
    allow(nexum_port).to receive_messages(
      fetch_balances: { available: false, simulated: false, reason: 'balances_unavailable', items: [],
                        x_request_id: 'xr-b' },
      fetch_summary: { available: true, simulated: true, period: { from: '2026-01-01', to: '2026-12-31' },
                       items: [], x_request_id: 'xr-s' }
    )
    allow(nexum_port).to receive(:list_requests).and_raise(
      Nexum::ApiError.new(http_status: 403, code: 'attendance_profile_incomplete', x_request_id: 'xr-r')
    )

    res = service.call(employee_ref: 'emp-1', filters: { year: '2026' })
    expect(res.dig(:balances, :available)).to be(false)
    expect(res.dig(:balances, :unavailable_message)).to include('saldi')
    expect(res.dig(:summary, :simulated)).to be(true)
    expect(res.dig(:requests, :reason)).to eq('attendance_profile_incomplete')
  end

  it 'handles Nexum::UnavailableError gracefully per section and records audit logs' do
    allow(nexum_port).to receive(:fetch_balances).and_raise(Nexum::UnavailableError, 'down')
    allow(nexum_port).to receive(:fetch_summary).and_raise(Nexum::UnavailableError, 'down')
    allow(nexum_port).to receive(:list_requests).and_return(available: true, items: [], x_request_id: 'xr-l')

    res = service.call(employee_ref: 'emp-1')
    expect(res.dig(:balances, :reason)).to eq('nexum_unavailable')
    expect(res.dig(:requests, :available)).to be(true)
    expect(AuditLog.where(capability: 'personal_data').count).to eq(3)
  end

  it 'validates from/to pairing and ordering' do
    expect { service.call(employee_ref: 'emp-1', filters: { from: '2026-01-01' }) }
      .to raise_error(described_class::InvalidFilterError)
    expect { service.call(employee_ref: 'emp-1', filters: { from: '2026-05-01', to: '2026-04-01' }) }
      .to raise_error(described_class::InvalidFilterError)
  end

  it 'validates 366-day max range' do
    expect { service.call(employee_ref: 'emp-1', filters: { from: '2026-01-01', to: '2027-01-15' }) }
      .to raise_error(described_class::InvalidFilterError) { |e| expect(e.code).to eq('range_too_wide') }
  end
end
