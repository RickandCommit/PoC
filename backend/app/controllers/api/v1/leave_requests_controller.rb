# frozen_string_literal: true

module Api
  module V1
    class LeaveRequestsController < ApplicationController
      include Leave::Errors

      MISSING_FIELD_LABELS = {
        'employee_contract' => 'contratto dipendente',
        'employee_id' => 'matricola',
        'fiscal_code' => 'codice fiscale'
      }.freeze

      SIMPLE_ERROR_MAP = {
        DraftNotConfirmableError => ['draft_not_confirmable', :conflict],
        ServiceNotEnabledError => ['service_not_enabled', :service_unavailable],
        OutcomeUnconfirmedError => ['outcome_unconfirmed', :service_unavailable],
        InternalBugError => ['internal_error', :internal_server_error]
      }.freeze

      def preview
        result = LeaveRequestWorkflow.new.preview(preview_params.to_h.symbolize_keys, session: resolve_preview_session)
        render json: result, status: :ok
      rescue PolicyDeniedError, ValidationError, DuplicateRequestError,
             ProfileIncompleteError, ServiceNotEnabledError, Nexum::UnavailableError => e
        render_workflow_error(e)
      end

      def confirm
        result = confirm_workflow
        response.set_header('Idempotent-Replayed', 'true') if result[:replayed]
        render json: result, status: :created
      rescue InvalidIdempotencyKeyError, DraftNotConfirmableError, PreviewMismatchError,
             DuplicateRequestError, ValidationError, ProfileIncompleteError,
             ServiceNotEnabledError, OutcomeUnconfirmedError, InternalBugError, Nexum::UnavailableError => e
        render_workflow_error(e)
      end

      private

      def confirm_workflow
        LeaveRequestWorkflow.new.confirm(
          draft_id: params[:draft_id].to_s, preview_digest: params[:preview_digest].to_s,
          idempotency_key: request.headers['Idempotency-Key'].to_s.strip
        )
      end

      def preview_params
        params.permit(:session_id, :record_type, :all_day, :start_date, :end_date, :start_time, :end_time, :notes)
      end

      def resolve_preview_session
        sid = params[:session_id].presence
        sid ? ChatSession.find(sid) : current_or_create_active_session
      rescue ActiveRecord::RecordNotFound
        current_or_create_active_session
      end

      def render_workflow_error(error)
        return render_api_error(**detailed_error_args(error)) if detailed_error_args(error)
        if error.is_a?(InvalidIdempotencyKeyError)
          return render_api_error(code: error.code, message: error.message,
                                  status: :bad_request)
        end

        code, status = SIMPLE_ERROR_MAP[error.class] || ['nexum_unavailable', :service_unavailable]
        msg = error.is_a?(Nexum::UnavailableError) ? 'Servizio NEXUM non raggiungibile.' : error.message
        render_api_error(code: code, message: msg, status: status)
      end

      def detailed_error_args(error)
        return validation_args(error) if error.is_a?(ValidationError)
        return policy_denied_args(error) if error.is_a?(PolicyDeniedError)
        return profile_incomplete_args(error) if error.is_a?(ProfileIncompleteError)
        if error.is_a?(DuplicateRequestError)
          return conflict_args('duplicate_request', error, existing_request: error.existing_request)
        end
        return unless error.is_a?(PreviewMismatchError)

        conflict_args('preview_mismatch', error, updated_preview: error.updated_preview)
      end

      def profile_incomplete_args(error)
        translated = error.missing.map { |field| MISSING_FIELD_LABELS[field.to_s] || field.to_s }
        { code: 'profile_incomplete', message: error.message, status: :unprocessable_content, missing: translated }
      end

      def validation_args(error)
        { code: error.code, message: error.message, status: :unprocessable_content, fields: error.fields }
      end

      def policy_denied_args(error)
        { code: 'policy_denied', message: error.message, status: :unprocessable_content,
          rule: error.rule, citation: error.citation }
      end

      def conflict_args(code, error, **extra)
        { code: code, message: error.message, status: :conflict, **extra }
      end
    end
  end
end
