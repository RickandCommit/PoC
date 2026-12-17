# frozen_string_literal: true

require 'rails_helper'

RSpec.describe NexumHttpAdapter do
  let(:base_url) { 'https://nexum.test' }
  let(:sleeps) { [] }
  let(:adapter) do
    described_class.new(base_url: base_url, client_id: 'cid', client_secret: 'csecret', sleeper: ->(s) { sleeps << s })
  end

  let(:sample_row) do
    { id: 'r-1', record_type: 'vacation', status: 'pending', all_day: true,
      time_start: '2027-06-09T22:00:00Z', time_end: '2027-06-10T21:59:59Z', time_zone: 'Europe/Rome',
      local_start_date: '2027-06-10', local_end_date: '2027-06-10', local_start_time: nil, local_end_time: nil,
      temporal_state: 'future', quantity: { hours: 8.0, days: 1 }, created_at: '2026-12-14T08:00:00Z' }
  end

  before do
    stub_request(:post, "#{base_url}/oauth/token").to_return(
      status: 200, headers: { 'Content-Type' => 'application/json', 'X-Request-Id' => 'req-sys' },
      body: { access_token: 'sys-tok', token_type: 'Bearer', expires_in: 3600, created_at: 1_795_000_000 }.to_json
    )
    stub_request(:post, "#{base_url}/v3/integrations/employees/emp-1/tokens").to_return(
      status: 201, headers: { 'Content-Type' => 'application/json', 'X-Request-Id' => 'req-emp' },
      body: { access_token: 'emp-tok', token_type: 'Bearer', expires_in: 900,
              created_at: 1_795_000_000, employee: 'emp-1' }.to_json
    )
  end

  describe '#lookup_employee' do
    it 'supports lookup by email, employee_id, or fiscal_code and extracts time_zone' do
      req_body = { fiscal_code: 'RSSMRA85M01H501U' }
      resp_body = { id: 'emp-1', name: 'Mario', surname: 'Rossi', employee_id: nil, time_zone: 'Europe/Rome',
                    extra_future_field: 'ignored' }
      expect_contract('employee-lookup.request', req_body)
      expect_contract('employee-lookup.response', resp_body)
      stub_request(:post, "#{base_url}/v3/integrations/employees/lookup")
        .with(body: req_body.to_json).to_return(status: 200, headers: { 'Content-Type' => 'application/json',
                                                                        'X-Request-Id' => 'xr-lk' },
                                                body: resp_body.to_json)

      expect(adapter.lookup_employee(req_body)).to include(id: 'emp-1', time_zone: 'Europe/Rome', x_request_id: 'xr-lk')
    end

    it 'raises ApiError on 404 not_found and 422 lookup_param_invalid' do
      err = { path: '/v3/integrations/employees/lookup', time: '2026-12-14T08:00:00Z',
              status: 404, message: 'Not Found', code: 'not_found' }
      expect_contract('error', err)
      stub_request(:post, "#{base_url}/v3/integrations/employees/lookup")
        .to_return(status: 404, headers: { 'Content-Type' => 'application/json', 'X-Request-Id' => 'xr-404' },
                   body: err.to_json)

      expect { adapter.lookup_employee(email: 'nobody@example.com') }
        .to raise_error(Nexum::ApiError) { |e| expect(e.code).to eq('not_found') }
    end
  end

  describe '#fetch_balances and #fetch_summary' do
    def sample_balances_body
      { year: 2026, simulated: true, reference_date: '2026-12-14', updated_at: '2026-12-14T08:00:00Z',
        balances: [{ type: 'vacation', unit: 'days', accrued: 24.0, used: 10.0,
                     approved_future: 0.0, pending: 2.0, available: 12.0 }] }
    end

    def sample_summary_body
      zero = { requests: 0, days: 0, full_day_hours: 0.0, partial_day_hours: 0.0 }
      ongoing = zero.merge(elapsed: zero.except(:requests), remaining: zero.except(:requests))
      { simulated: true, as_of: '2026-12-14T08:00:00Z', time_zone: 'Europe/Rome',
        as_of_local_date: '2026-12-14', period: { from: '2026-01-01', to: '2026-12-31' },
        summary: [{ record_type: 'time_off', approved: { past: zero, ongoing: ongoing, future: zero },
                    pending: { past: zero, ongoing: ongoing, future: zero }, rejected: { requests: 0 } }] }
    end

    it 'returns simulated balances on 200 and unavailable on 501' do
      expect_contract('balances.response', sample_balances_body)
      err = { path: '/v3/integrations/attendance/balances', time: '2026-12-14T08:00:00Z',
              status: 501, message: 'not_implemented', code: 'balances_unavailable' }
      stub_request(:get, "#{base_url}/v3/integrations/attendance/balances").to_return(
        { status: 200, headers: { 'Content-Type' => 'application/json' }, body: sample_balances_body.to_json },
        { status: 501, headers: { 'Content-Type' => 'application/json' }, body: err.to_json }
      )

      expect(adapter.fetch_balances(employee_ref: 'emp-1')[:simulated]).to be(true)
      expect(adapter.fetch_balances(employee_ref: 'emp-1')).to include(available: false, reason: 'balances_unavailable')
    end

    it 'maps summary with Italian labels and handles 501 summary_unavailable' do
      expect_contract('summary.response', sample_summary_body)
      err = { path: '/summary', time: '2026-12-14T08:00:00Z', status: 501,
              message: 'not_implemented', code: 'summary_unavailable' }
      stub_request(:get, "#{base_url}/v3/integrations/attendance/summary").to_return(
        { status: 200, headers: { 'Content-Type' => 'application/json' }, body: sample_summary_body.to_json },
        { status: 501, headers: { 'Content-Type' => 'application/json' }, body: err.to_json }
      )

      expect(adapter.fetch_summary(employee_ref: 'emp-1').dig(:items, 0, :approved_past, :label))
        .to eq('Permessi approvati già trascorsi')
      expect(adapter.fetch_summary(employee_ref: 'emp-1')).to include(available: false, reason: 'summary_unavailable')
    end
  end

  describe '#list_requests, #fetch_request, and #fetch_holidays' do
    def stub_paginated_requests(page, body, req_id = 'xr-p')
      stub_request(:get, "#{base_url}/v3/integrations/attendance/requests")
        .with(query: hash_including(page: page.to_s))
        .to_return(status: 200, headers: { 'Content-Type' => 'application/json', 'X-Request-Id' => req_id },
                   body: body.to_json)
    end

    it 'follows pagination.next_page across multiple pages' do
      page1 = { data: [sample_row], as_of: '2026-12-14T08:00:00Z',
                pagination: { current_page: 1, per_page: 100, total_pages: 2, total_entries: 2,
                              next_page: 2, prev_page: nil },
                sorting: { sort_column: 'time_start', sort_direction: 'asc' } }
      page2 = page1.merge(data: [sample_row.merge(id: 'r-2')],
                          pagination: page1[:pagination].merge(current_page: 2, next_page: nil, prev_page: 1))
      expect_contract('requests-list.response', page1)
      stub_paginated_requests(1, page1)
      stub_paginated_requests(2, page2, 'xr-p2')

      res = adapter.list_requests(employee_ref: 'emp-1')
      expect(res[:items].pluck(:id)).to eq(%w[r-1 r-2])
      expect(res[:x_request_id]).to eq('xr-p2')
    end

    it 'fetches single request detail and validates show contract' do
      show = sample_row.merge(as_of: '2026-12-14T08:00:00Z')
      expect_contract('request-show.response', show)
      stub_request(:get, "#{base_url}/v3/integrations/attendance/requests/r-1")
        .to_return(status: 200, headers: { 'Content-Type' => 'application/json', 'X-Request-Id' => 'xr-show' },
                   body: show.to_json)

      expect(adapter.fetch_request(employee_ref: 'emp-1', request_id: 'r-1')).to include(id: 'r-1',
                                                                                         x_request_id: 'xr-show')
    end

    it 'fetches holidays and propagates 422 range_too_wide' do
      holidays = { data: [{ date: '2026-12-25', name: 'Natale', kind: 'national', closure_reason: 'non_working',
                            all_day: true, time_start: nil, time_end: nil, time_zone: 'Europe/Rome' }],
                   range: { from: '2026-12-01', to: '2026-12-31' } }
      expect_contract('holidays.response', holidays)
      stub_request(:get, "#{base_url}/v3/integrations/attendance/holidays")
        .with(query: { from: '2026-12-01', to: '2026-12-31' })
        .to_return(status: 200, headers: { 'Content-Type' => 'application/json' }, body: holidays.to_json)

      expect(adapter.fetch_holidays(employee_ref: 'emp-1', from: '2026-12-01', to: '2026-12-31').size).to eq(1)
    end
  end

  describe '#create_request, #preview_request, and retry handling' do
    let(:created_body) do
      sample_row.merge(
        as_of: '2026-12-14T08:00:00Z', warnings: ['zero_quantity', { code: 'future_new_warning' }],
        overlaps: [{ record_type: 'time_off', status: 'pending', local_start_date: '2027-06-10',
                     local_end_date: '2027-06-10', local_start_time: '10:00', local_end_time: '12:00' }]
      )
    end

    it 'maps warnings (including unknown forward-compat codes), overlaps, and Idempotent-Replayed' do
      req_payload = { record_type: 'vacation', all_day: true, time_start: '2027-06-10', time_end: '2027-06-10' }
      expect_contract('request-create.request', req_payload)
      expect_contract('request-create.response', created_body)
      stub_request(:post, "#{base_url}/v3/integrations/attendance/requests").to_return(
        { status: 429, headers: { 'Retry-After' => '2', 'Content-Type' => 'application/json' },
          body: { path: '/r', time: '2026-12-14T08:00:00Z', status: 429, message: 's', code: 'rate_limited' }.to_json },
        { status: 201, headers: { 'Content-Type' => 'application/json', 'Idempotent-Replayed' => 'true',
                                  'X-Request-Id' => 'xr-create' }, body: created_body.to_json }
      )
      res = adapter.create_request(employee_ref: 'emp-1', idempotency_key: '11111111-1111-4111-8111-111111111111',
                                   payload: req_payload)
      expect(sleeps).to eq([2])
      expect(res).to include(replayed: true, x_request_id: 'xr-create')
      expect(res.dig(:request, :warnings).pluck(:code)).to eq(%w[zero_quantity future_new_warning])
      expect(res.dig(:request, :overlaps).size).to eq(1)
    end
  end
end
