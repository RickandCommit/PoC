# frozen_string_literal: true

require 'rails_helper'

RSpec.describe ContractHelper do
  let(:schemas_dir) { Pathname(ENV.fetch('CONTRACTS_SCHEMA_DIR', Rails.root.join('../contracts/schemas'))) }

  let(:sample_request) do
    {
      id: 'c1f0a6d2-8b47-4e0c-9d5a-3e7b12f4a680', record_type: 'vacation', status: 'pending', all_day: true,
      time_start: '2027-05-30T22:00:00.000Z', time_end: '2027-06-04T21:59:59.000Z', time_zone: 'Europe/Rome',
      local_start_date: '2027-05-31', local_end_date: '2027-06-04', local_start_time: nil, local_end_time: nil,
      temporal_state: 'future', notes: 'Ferie estive', reject_reason: nil, origin: 'integration',
      quantity: { hours: 32.0, days: 4 }, created_at: '2026-12-14T09:00:00.000Z', processed_at: nil
    }
  end

  it 'loads and parses all 16 official v0.8 schemas' do
    files = schemas_dir.glob('*.json')
    expect(files.size).to eq(16)
    files.each { |file| expect { load_contract_schema(file.basename('.json').to_s) }.not_to raise_error }
  end

  it 'validates OAuth and employee lookup schemas' do
    expect_contract('token.request', { grant_type: 'client_credentials', client_id: 'c', client_secret: 's' })
    expect_contract('token.response', { access_token: 'tok', token_type: 'Bearer', expires_in: 3600, created_at: 1 })
    expect_contract('token.error', { path: '/oauth/token', time: '2026-12-14T09:00:00Z', status: 401, message: 'err' })
    expect_contract('employee-lookup.response', { id: 'e1', name: 'Mario', surname: 'Rossi', employee_id: nil,
                                                  time_zone: 'Europe/Rome' })
    expect_contract('employee-token.response', { access_token: 'et', token_type: 'Bearer', expires_in: 900,
                                                 created_at: 1, employee: 'e1' })
  end

  it 'validates request, show, list, preview, and create schemas' do
    expect_contract('request', sample_request)
    expect_contract('request-show.response', sample_request.merge(as_of: '2026-12-14T09:00:00Z'))
    list = { data: [sample_request.merge(quantity_in_period: { hours: 32.0, days: 4 })],
             as_of: '2026-12-14T09:00:00Z', period: { from: '2027-01-01', to: '2027-12-31' },
             pagination: { current_page: 1, per_page: 100, total_pages: 1, total_entries: 1,
                           next_page: nil, prev_page: nil },
             sorting: { sort_column: 'time_start', sort_direction: 'asc' } }
    expect_contract('requests-list.response', list)
    expect_contract('request-create.response', sample_request.merge(as_of: '2026-12-14T09:00:00Z',
                                                                    warnings: [], overlaps: []))
  end

  it 'validates preview, summary, holidays, balances, and error schemas' do
    expect_contract('request-preview.response', {
                      as_of: '2026-12-14T09:00:00Z', warnings: ['zero_quantity'], overlaps: [],
                      preview_digest: 'a' * 64,
                      preview: sample_request.slice(:record_type, :all_day, :time_start, :time_end, :time_zone,
                                                    :local_start_date, :local_end_date, :local_start_time,
                                                    :local_end_time, :quantity).merge(status_on_create: 'pending')
                    })
    expect_contract('holidays.response', { data: [], range: { from: '2026-12-01', to: '2026-12-31' } })
    expect_contract('error', { path: '/v3/integrations/x', time: '2026-12-14T09:00:00Z', status: 422,
                               message: 'Unprocessable', code: 'validation_failed', errors: { notes: ['too long'] } })
  end

  it 'rejects bare date without all_day: true, 256-char notes, and bad preview_digest' do
    bare = { record_type: 'time_off', all_day: false, time_start: '2027-06-01', time_end: '2027-06-01' }
    long_notes = { record_type: 'vacation', all_day: true, time_start: '2027-06-01', time_end: '2027-06-02',
                   notes: 'a' * 256 }
    bad_digest = { record_type: 'vacation', all_day: true, time_start: '2027-06-01', time_end: '2027-06-02',
                   preview_digest: 'not-hex' }

    expect(contract_errors('request-create.request', bare)).not_to be_empty
    expect(contract_errors('request-create.request', long_notes)).not_to be_empty
    expect(contract_errors('request-create.request', bad_digest)).not_to be_empty
  end

  it 'rejects invalid token.error with code, multi-field lookup, and missing as_of' do
    token_err_with_code = { path: '/oauth/token', time: '2026-12-14T09:00:00Z', status: 401,
                            message: 'invalid', code: 'invalid_token' }
    multi_lookup = { email: 'mario@example.com', employee_id: '0042' }
    missing_as_of = sample_request.merge(warnings: [], overlaps: [])

    expect(contract_errors('token.error', token_err_with_code)).not_to be_empty
    expect(contract_errors('employee-lookup.request', multi_lookup)).not_to be_empty
    expect(contract_errors('request-create.response', missing_as_of)).not_to be_empty
  end
end
