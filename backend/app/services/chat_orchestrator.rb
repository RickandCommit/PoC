# frozen_string_literal: true

# Orchestratore principale del dialogo: persistenza messaggi, PromptGuard, tool RAG/NEXUM e AuditLog.
class ChatOrchestrator
  HISTORY_LIMIT = 12
  BLOCKED_MESSAGE = 'Richiesta non consentita dalle regole di sicurezza del Concierge.'

  def initialize(llm_port: RubyLlmBedrockAdapter.new, nexum_port: NexumHttpAdapter.new, **deps)
    @llm_port = llm_port
    @nexum_port = nexum_port
    @rag_retriever = deps[:rag_retriever] || RagRetriever.new(llm_port: @llm_port)
    @overview_service = deps[:overview_service] || AttendanceOverviewService.new(nexum_port: @nexum_port)
    @leave_workflow = deps[:leave_workflow] || LeaveRequestWorkflow.new(nexum_port: @nexum_port)
    @prompt_guard = deps[:prompt_guard] || PromptGuard.new
    @audit_logger = deps[:audit_logger] || AuditLogger.new
  end

  def reply(session_id:, message:)
    session = ChatSession.find(session_id)
    save_user_message!(session, message)
    return handle_blocked(session) unless @prompt_guard.safe?(message)

    turn_ctx = ChatTools::TurnContext.new(session: session)
    llm_result = @llm_port.generate_reply(
      messages: recent_history(session),
      tools: build_tools(turn_ctx),
      context: { session_id: session.id, time_zone: session.time_zone }
    )
    finalize_turn(session, turn_ctx, llm_result)
  end

  private

  def save_user_message!(session, message)
    session.messages.create!(role: 'user', kind: 'info', content: message)
  end

  def handle_blocked(session)
    assistant_msg = session.messages.create!(role: 'assistant', kind: 'policy_denied', content: BLOCKED_MESSAGE)
    @audit_logger.record(chat_session_id: session.id, employee_ref: session.employee_ref,
                         capability: 'company_knowledge', operation: 'chat.guard', outcome: 'rejected')
    ChatMessageSerializer.reply_payload(assistant_msg)
  end

  def recent_history(session)
    session.messages.where(role: %w[user assistant]).order(:id).last(HISTORY_LIMIT).map do |msg|
      { role: msg.role, content: msg.content }
    end
  end

  def build_tools(turn_ctx)
    [
      ChatTools::SearchCompanyPolicyTool.new(context: turn_ctx, retriever: @rag_retriever),
      ChatTools::SearchProductManualTool.new(context: turn_ctx, retriever: @rag_retriever),
      ChatTools::GetAttendanceOverviewTool.new(context: turn_ctx, overview_service: @overview_service),
      ChatTools::PrepareLeavePreviewTool.new(context: turn_ctx, workflow: @leave_workflow)
    ]
  end

  def finalize_turn(session, turn_ctx, llm_result)
    clean_text = @prompt_guard.sanitize_output(llm_result[:reply])
    kind = resolve_kind(turn_ctx, clean_text)
    payload = build_message_payload(turn_ctx)
    assistant_msg = persist_assistant_message!(session, kind, clean_text, payload, llm_result)
    record_turn_audit(session, turn_ctx, kind, llm_result)
    ChatMessageSerializer.reply_payload(assistant_msg)
  end

  def resolve_kind(turn_ctx, reply_text)
    return 'leave_preview' if turn_ctx.leave_preview.present?
    return 'policy_denied' if turn_ctx.policy_denied.present?
    return turn_ctx.attendance_focus.to_s if turn_ctx.attendance.present?
    return 'rag' if turn_ctx.citations.any?
    return 'abstention' if turn_ctx.abstained
    return 'clarification' if reply_text.end_with?('?')

    'info'
  end

  def build_message_payload(turn_ctx)
    {
      citations: turn_ctx.citations,
      balances: turn_ctx.attendance,
      summary: turn_ctx.attendance&.dig(:summary),
      leave_preview: turn_ctx.leave_preview
    }
  end

  def persist_assistant_message!(session, kind, text, payload, llm_result)
    session.messages.create!(
      role: 'assistant', kind: kind, content: text, payload: payload,
      model_id: llm_result[:model_id], input_tokens: llm_result[:input_tokens],
      output_tokens: llm_result[:output_tokens]
    )
  end

  def record_turn_audit(session, turn_ctx, kind, llm_result)
    @audit_logger.record(
      chat_session_id: session.id, employee_ref: session.employee_ref,
      capability: turn_ctx.capability, operation: 'chat.message',
      outcome: kind == 'abstention' ? 'abstained' : 'success',
      input_tokens: llm_result[:input_tokens], output_tokens: llm_result[:output_tokens],
      details: { kind: kind, citations: turn_ctx.citations.map { |c| c.slice(:document_id, :version, :section) } }
    )
  end
end
