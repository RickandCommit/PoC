# frozen_string_literal: true

require 'rails_helper'

RSpec.describe LeaveRequestWorkflow do
  let(:session) { ChatSession.create!(employee_ref: 'emp-1', time_zone: 'Europe/Rome') }
  let(:nexum_port) { instance_double(NexumHttpAdapter) }
  let(:workflow) { described_class.new(nexum_port: nexum_port) }
  let(:digest) { 'a' * 64 }

  let(:preview_raw) do
    {
      'as_of' => '2026-12-14T10:00:00Z', 'warnings' => [], 'overlaps' => [],
      'preview_digest' => digest, 'x_request_id' => 'xr-prev',
      'preview' => {
        'record_type' => 'time_off', 'all_day' => false,
        'time_start' => '2027-06-01T13:00:00Z', 'time_end' => '2027-06-01T15:00:00Z',
        'time_zone' => 'Europe/Rome', 'local_start_date' => '2027-06-01', 'local_end_date' => '2027-06-01',
        'local_start_time' => '15:00', 'local_end_time' => '17:00', 'notes' => nil,
        'quantity' => { 'hours' => 2.0, 'days' => nil }, 'status_on_create' => 'pending'
      }
    }
  end

  describe '#preview' do
    it 'formats summer DST (+02:00) and winter CET (+01:00) offsets via TZInfo' do
      allow(nexum_port).to receive(:preview_request).and_return(preview_raw)
      workflow.preview({ record_type: 'time_off', all_day: false, start_date: '2027-06-01',
                         end_date: '2027-06-01', start_time: '15:00', end_time: '17:00' }, session: session)
      workflow.preview({ record_type: 'time_off', all_day: false, start_date: '2027-01-25',
                         end_date: '2027-01-25', start_time: '09:00', end_time: '11:00' }, session: session)

      expect(nexum_port).to have_received(:preview_request)
        .with(employee_ref: 'emp-1', payload: hash_including(time_start: '2027-06-01T15:00:00+02:00'))
      expect(nexum_port).to have_received(:preview_request)
        .with(employee_ref: 'emp-1', payload: hash_including(time_start: '2027-01-25T09:00:00+01:00'))
    end

    it 'always sends explicit all_day boolean even when nil is passed' do
      allow(nexum_port).to receive(:preview_request).and_return(preview_raw)
      res = workflow.preview({ record_type: 'vacation', all_day: nil, start_date: '2027-06-01',
                               end_date: '2027-06-01' }, session: session)

      expect(nexum_port).to have_received(:preview_request)
        .with(employee_ref: 'emp-1', payload: hash_including(all_day: true, time_start: '2027-06-01'))
      expect(LeaveDraft.find(res[:draft_id]).status).to eq('awaiting_confirmation')
    end

    it 'rejects sick_leave without notes, bad all_day combos, and reversed dates' do
      bad_sick = { record_type: 'sick_leave', all_day: true, start_date: '2027-02-01', end_date: '2027-02-01' }
      bad_overtime = { record_type: 'overtime', all_day: true, start_date: '2027-02-01', end_date: '2027-02-01' }
      reversed = { record_type: 'vacation', all_day: true, start_date: '2027-06-05', end_date: '2027-06-01' }

      expect { workflow.preview(bad_sick, session: session) }.to raise_error(Leave::Errors::ValidationError)
      expect { workflow.preview(bad_overtime, session: session) }.to raise_error(Leave::Errors::ValidationError)
      expect { workflow.preview(reversed, session: session) }.to raise_error(Leave::Errors::ValidationError)
    end
  end

  describe '#confirm' do
    def idem_key
      '11111111-1111-4111-8111-111111111111'
    end

    def create_awaiting_draft
      allow(nexum_port).to receive(:preview_request).and_return(preview_raw)
      res = workflow.preview({ record_type: 'time_off', all_day: false, start_date: '2027-06-01',
                               end_date: '2027-06-01', start_time: '15:00', end_time: '17:00' }, session: session)
      LeaveDraft.find(res[:draft_id])
    end

    it 'persists idempotency_key before calling NEXUM and raises OutcomeUnconfirmedError on UnavailableError' do
      draft = create_awaiting_draft
      allow(nexum_port).to receive(:create_request).and_raise(Nexum::UnavailableError, 'timeout')

      expect { workflow.confirm(draft_id: draft.id, preview_digest: digest, idempotency_key: idem_key) }
        .to raise_error(Leave::Errors::OutcomeUnconfirmedError)
      expect(draft.reload.idempotency_key).to eq(idem_key)
      expect(AuditLog.last.error_code).to eq('outcome_unconfirmed')
    end

    it 'handles 409 preview_mismatch from NEXUM by marking old draft failed and returning updated_preview' do
      draft = create_awaiting_draft
      allow(nexum_port).to receive(:create_request).and_raise(
        Nexum::ApiError.new(http_status: 409, code: 'preview_mismatch', x_request_id: 'xr-mm')
      )

      expect { workflow.confirm(draft_id: draft.id, preview_digest: digest, idempotency_key: idem_key) }
        .to raise_error(Leave::Errors::PreviewMismatchError) { |e| expect(e.updated_preview[:draft_id]).not_to eq(draft.id) }
      expect(draft.reload.status).to eq('failed')
    end

    it 'translates 409 duplicate_request and 422 idempotency_key_reused' do
      draft = create_awaiting_draft
      allow(nexum_port).to receive(:create_request).and_raise(
        Nexum::ApiError.new(http_status: 409, code: 'duplicate_request', body: { 'existing_request_id' => 'nx-9' })
      )
      allow(nexum_port).to receive(:fetch_request).and_return(id: 'nx-9', status: 'pending')

      expect { workflow.confirm(draft_id: draft.id, preview_digest: digest, idempotency_key: idem_key) }
        .to raise_error(Leave::Errors::DuplicateRequestError) { |e| expect(e.existing_request[:id]).to eq('nx-9') }

      allow(nexum_port).to receive(:create_request).and_raise(
        Nexum::ApiError.new(http_status: 422, code: 'idempotency_key_reused')
      )
      expect { workflow.confirm(draft_id: draft.id, preview_digest: digest, idempotency_key: idem_key) }
        .to raise_error(Leave::Errors::InternalBugError)
    end
  end
end
