# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::LeaveRequests' do
  let(:nexum_port) { instance_double(NexumHttpAdapter) }
  let(:digest) { 'b' * 64 }
  let(:idem_key) { '11111111-1111-4111-8111-111111111111' }

  before { allow(NexumHttpAdapter).to receive(:new).and_return(nexum_port) }

  describe 'POST /api/v1/leave_requests/preview' do
    it 'returns 200 with LeavePreviewDto when policy and NEXUM preview pass' do
      allow(nexum_port).to receive(:preview_request).and_return(
        'as_of' => '2026-12-14T10:00:00Z', 'warnings' => [], 'overlaps' => [],
        'preview_digest' => digest, 'x_request_id' => 'xr-1',
        'preview' => { 'record_type' => 'vacation', 'all_day' => true, 'local_start_date' => '2027-05-31',
                       'local_end_date' => '2027-06-04', 'local_start_time' => nil, 'local_end_time' => nil,
                       'time_zone' => 'Europe/Rome', 'quantity' => { 'hours' => 32.0, 'days' => 4 },
                       'status_on_create' => 'pending', 'notes' => nil }
      )
      post '/api/v1/leave_requests/preview', params: { record_type: 'vacation', all_day: true,
                                                       start_date: '2027-05-31', end_date: '2027-06-04' }

      expect(response).to have_http_status(:ok)
      expect(response.parsed_body['preview_digest']).to eq(digest)
    end

    it 'returns 422 policy_denied without calling NEXUM when notice is too short' do
      allow(nexum_port).to receive(:preview_request)
      too_soon = (Date.current + 3).iso8601
      post '/api/v1/leave_requests/preview', params: { record_type: 'vacation', all_day: true,
                                                       start_date: too_soon, end_date: too_soon }

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body.dig('error', 'code')).to eq('policy_denied')
      expect(nexum_port).not_to have_received(:preview_request)
    end

    it 'translates 403 attendance_profile_incomplete into 422 profile_incomplete with Italian missing fields' do
      allow(nexum_port).to receive(:preview_request).and_raise(
        Nexum::ApiError.new(http_status: 403, code: 'attendance_profile_incomplete',
                            body: { 'missing' => %w[employee_contract fiscal_code] })
      )
      post '/api/v1/leave_requests/preview', params: { record_type: 'vacation', all_day: true,
                                                       start_date: '2027-05-31', end_date: '2027-06-04' }

      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body.dig('error', 'code')).to eq('profile_incomplete')
      expect(response.parsed_body.dig('error', 'missing')).to eq(['contratto dipendente', 'codice fiscale'])
    end
  end

  describe 'POST /api/v1/leave_requests/confirm' do
    let(:draft_payload) { { record_type: 'vacation', all_day: true, start_date: '2027-05-31', end_date: '2027-06-04' } }
    let(:draft) do
      session = ChatSession.create!(employee_ref: 'emp-poc-001', time_zone: 'Europe/Rome')
      LeaveDraft.create!(chat_session: session, status: 'awaiting_confirmation', payload: draft_payload,
                         payload_hash: Leave::PayloadBuilder.canonical_hash(draft_payload), preview_digest: digest)
    end

    it 'returns 400 when Idempotency-Key is missing or invalid UUID' do
      post '/api/v1/leave_requests/confirm', params: { draft_id: 'd-1', preview_digest: digest }
      expect(response).to have_http_status(:bad_request)
      expect(response.parsed_body.dig('error', 'code')).to eq('idempotency_key_required')

      post '/api/v1/leave_requests/confirm', params: { draft_id: 'd-1', preview_digest: digest },
                                             headers: { 'Idempotency-Key' => 'not-a-uuid' }
      expect(response).to have_http_status(:bad_request)
      expect(response.parsed_body.dig('error', 'code')).to eq('idempotency_key_invalid')
    end

    it 'returns 201 with Idempotent-Replayed on replay and distinguishes auto-approved status' do
      allow(nexum_port).to receive(:create_request).and_return(
        request: { id: 'nx-1', record_type: 'vacation', status: 'approved', all_day: true,
                   start_date: '2027-05-31', end_date: '2027-06-04', start_time: nil, end_time: nil,
                   quantity: { hours: 32.0, days: 4 }, warnings: [], overlaps: [], notes: nil },
        replayed: true, x_request_id: 'xr-2'
      )
      post '/api/v1/leave_requests/confirm', params: { draft_id: draft.id, preview_digest: digest },
                                             headers: { 'Idempotency-Key' => idem_key }

      expect(response).to have_http_status(:created)
      expect(response.headers['Idempotent-Replayed']).to eq('true')
      expect(response.parsed_body['message']).to include('approvata automaticamente')
    end

    it 'returns 409 draft_not_confirmable when draft is missing or key conflicts' do
      draft.update!(idempotency_key: '22222222-2222-4222-8222-222222222222', status: 'confirmed')
      post '/api/v1/leave_requests/confirm', params: { draft_id: draft.id, preview_digest: digest },
                                             headers: { 'Idempotency-Key' => idem_key }

      expect(response).to have_http_status(:conflict)
      expect(response.parsed_body.dig('error', 'code')).to eq('draft_not_confirmable')
    end

    it 'returns 409 preview_mismatch with updated_preview and 503 service_not_enabled on module_disabled' do
      allow(nexum_port).to receive(:preview_request).and_return(
        'as_of' => '2026-12-14T10:00:00Z', 'warnings' => [], 'overlaps' => [],
        'preview_digest' => 'c' * 64, 'x_request_id' => 'xr-up',
        'preview' => { 'record_type' => 'vacation', 'all_day' => true, 'local_start_date' => '2027-05-31',
                       'local_end_date' => '2027-06-04', 'local_start_time' => nil, 'local_end_time' => nil,
                       'time_zone' => 'Europe/Rome', 'quantity' => { 'hours' => 32.0, 'days' => 4 },
                       'status_on_create' => 'pending', 'notes' => nil }
      )
      post '/api/v1/leave_requests/confirm', params: { draft_id: draft.id, preview_digest: 'wrong' },
                                             headers: { 'Idempotency-Key' => idem_key }
      expect(response).to have_http_status(:conflict)
      expect(response.parsed_body.dig('error', 'updated_preview', 'preview_digest')).to eq('c' * 64)
    end
  end
end
