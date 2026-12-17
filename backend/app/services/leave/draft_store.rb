# frozen_string_literal: true

module Leave
  # Gestisce persistenza, lock della chiave di idempotenza e verifica impronta su LeaveDraft.
  class DraftStore
    include Leave::Errors

    UUID_REGEX = /\A[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\z/i

    def create_awaiting!(session, normalized, raw)
      LeaveDraft.create!(
        chat_session: session, status: 'awaiting_confirmation', payload: normalized,
        payload_hash: Leave::PayloadBuilder.canonical_hash(normalized),
        preview_digest: raw.fetch('preview_digest')
      )
    end

    def validate_idempotency_key!(key)
      if key.blank?
        raise InvalidIdempotencyKeyError.new(code: 'idempotency_key_required',
                                             message: 'Intestazione Idempotency-Key obbligatoria.')
      end
      return if key.match?(UUID_REGEX)

      raise InvalidIdempotencyKeyError.new(code: 'idempotency_key_invalid',
                                           message: 'Idempotency-Key deve essere un UUID valido.')
    end

    def find_confirmable!(draft_id, idempotency_key)
      draft = LeaveDraft.find_by(id: draft_id)
      raise DraftNotConfirmableError, 'Bozza non trovata o scaduta.' unless draft

      confirmable = %w[awaiting_confirmation confirmed submitted].include?(draft.status)
      key_conflict = draft.idempotency_key.present? && draft.idempotency_key != idempotency_key
      raise DraftNotConfirmableError, 'Questa bozza non può più essere confermata.' if !confirmable || key_conflict

      draft
    end

    def digest_matches?(draft, preview_digest)
      payload_sym = draft.payload.deep_symbolize_keys
      draft.preview_digest == preview_digest &&
        draft.payload_hash == Leave::PayloadBuilder.canonical_hash(payload_sym)
    end

    def lock_idempotency_key!(draft, idempotency_key)
      return if draft.idempotency_key == idempotency_key

      draft.update!(idempotency_key: idempotency_key,
                    first_sent_at: draft.first_sent_at || Time.current, status: 'confirmed')
    end

    def finalize!(draft, result)
      draft.update!(status: 'submitted', nexum_request_id: result[:request][:id],
                    nexum_status: result[:request][:status], confirmed_at: draft.confirmed_at || Time.current)
    end
  end
end
