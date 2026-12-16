# frozen_string_literal: true

module ChatTools
  class PrepareLeavePreviewTool < RubyLLM::Tool
    description "Prepara e valida l'anteprima di una richiesta ferie/permessi senza inviarla definitivamente. " \
                'Usare sempre date locali YYYY-MM-DD e orari locali HH:MM.'

    param :record_type, type: :string, desc: 'vacation, time_off, sick_leave o overtime'
    param :all_day, type: :boolean, desc: 'true per giornata intera, false per ore'
    param :start_date, type: :string, desc: 'Data inizio locale YYYY-MM-DD'
    param :end_date, type: :string, desc: 'Data fine locale YYYY-MM-DD'
    param :start_time, type: :string, desc: 'Ora inizio locale HH:MM (se all_day=false)', required: false
    param :end_time, type: :string, desc: 'Ora fine locale HH:MM (se all_day=false)', required: false
    param :notes, type: :string, desc: 'Note opzionali (massimo 255 caratteri)', required: false

    def initialize(context:, workflow:)
      super()
      @context = context
      @workflow = workflow
    end

    def execute(**args)
      @context.capability = 'request_submission'
      preview = @workflow.preview(args, session: @context.session)
      @context.leave_preview = preview
      { status: 'preview_ready', preview: preview }.to_json
    rescue Leave::Errors::PolicyDeniedError, Leave::Errors::DuplicateRequestError,
           Leave::Errors::ValidationError, Leave::Errors::ProfileIncompleteError,
           Leave::Errors::ServiceNotEnabledError => e
      handle_preview_error(e)
    end

    private

    def handle_preview_error(error)
      return handle_policy_denied(error) if error.is_a?(Leave::Errors::PolicyDeniedError)

      payload = error_payload(error)
      payload.merge(message: error.message).to_json
    end

    def error_payload(error)
      case error
      when Leave::Errors::DuplicateRequestError
        { status: 'duplicate_request', existing_request: error.existing_request }
      when Leave::Errors::ValidationError
        { status: 'validation_failed', fields: error.fields }
      when Leave::Errors::ProfileIncompleteError
        { status: 'profile_incomplete', missing: error.missing }
      else { status: 'service_not_enabled' }
      end
    end

    def handle_policy_denied(error)
      @context.policy_denied = { message: error.message, rule: error.rule, citation: error.citation }
      @context.add_citations([error.citation]) if error.citation.present?
      { status: 'policy_denied', rule: error.rule, message: error.message }.to_json
    end
  end
end
