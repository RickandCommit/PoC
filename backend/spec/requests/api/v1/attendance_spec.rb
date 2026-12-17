# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::Attendance' do
  describe 'GET /api/v1/attendance/overview' do
    let(:overview_payload) do
      {
        as_of_date: '2026-12-14',
        time_zone: 'Europe/Rome',
        balances: { available: false, simulated: false, reason: 'balances_unavailable',
                    unavailable_message: 'Saldi non disponibili', items: [] },
        summary: {
          available: true, simulated: true, period: { from: '2026-01-01', to: '2026-12-31' },
          items: [{
            record_type: 'vacation',
            approved_past: { requests: 1, days: 2, hours_full_day: 16.0, hours_partial: 0.0,
                             label: 'Ferie approvate già trascorse' },
            approved_ongoing: { requests: 0, days: 0, hours_full_day: 0.0, hours_partial: 0.0,
                                elapsed: { days: 0, hours_full_day: 0.0, hours_partial: 0.0, label: 'fino a ieri' },
                                remaining: { days: 0, hours_full_day: 0.0, hours_partial: 0.0 } },
            approved_future: { requests: 0, days: 0, hours_full_day: 0.0, hours_partial: 0.0 },
            pending: { past: { requests: 0 }, ongoing: { requests: 0 }, future: { requests: 0 } },
            rejected: { requests: 0 }
          }]
        },
        requests: { available: true, items: [], pagination: { page: 1, per_page: 100, total_pages: 1 } }
      }
    end

    it 'returns 200 with independent sections including 501 unavailable handling' do
      service = instance_double(AttendanceOverviewService, call: overview_payload)
      allow(AttendanceOverviewService).to receive(:new).and_return(service)

      get '/api/v1/attendance/overview'

      expect(response).to have_http_status(:ok)
      body = response.parsed_body
      expect(body.dig('balances', 'available')).to be(false)
      expect(body.dig('summary', 'items', 0, 'approved_past', 'label')).to eq('Ferie approvate già trascorse')
      expect(body.dig('summary', 'items', 0, 'approved_ongoing', 'elapsed', 'label')).to eq('fino a ieri')
    end

    it 'returns 422 when only one of from/to is provided' do
      get '/api/v1/attendance/overview', params: { from: '2026-01-01' }

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body.dig('error', 'code')).to eq('invalid_date')
    end
  end
end
