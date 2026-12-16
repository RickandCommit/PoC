# frozen_string_literal: true

module Bedrock
  # Router deterministico per LLM_MOCK=true che esercita i tool reali di RAG, presenze e ferie.
  class MockChatRouter
    DATE_REGEX = /\b(\d{4}-\d{2}-\d{2})\b/
    TIME_REGEX = /\b([01]\d|2[0-3]):([0-5]\d)\b/

    def call(messages:, tools:)
      query = messages.reverse.find { |m| m[:role].to_s == 'user' }&.dig(:content).to_s
      reply = route_query(query, tools)
      { reply: reply, model_id: 'mock-bedrock-claude', input_tokens: query.split.size * 2,
        output_tokens: reply.split.size * 2 }
    end

    private

    def route_query(query, tools)
      dates = query.scan(DATE_REGEX).flatten
      return handle_leave_intent(query, dates, tools) if leave_intent?(query) && dates.any?
      return handle_attendance_intent(query, tools) if attendance_intent?(query)
      return handle_manual_intent(query, tools) if manual_intent?(query)

      handle_policy_intent(query, tools)
    end

    def leave_intent?(query)
      query.match?(/\b(ferie|permess[oi]|malattia|straordinari[oi]?|richied[eo]|prenot)\b/i)
    end

    def attendance_intent?(query)
      query.match?(/\b(sald[oi]|quante ferie|riepilog|richieste in attesa|mie richieste|stato richieste)\b/i)
    end

    def manual_intent?(query)
      query.match?(/\b(manuale|come\s+si\s+usa|piattaforma|portale|timbratur|interfaccia|nexum)\b/i)
    end

    def handle_leave_intent(query, dates, tools)
      tool = find_tool(tools, ChatTools::PrepareLeavePreviewTool)
      return 'Posso aiutarti con la richiesta. Specifica tipologia e date YYYY-MM-DD.' unless tool

      result = JSON.parse(tool.execute(**build_leave_args(query, dates)))
      format_leave_result(result)
    end

    def build_leave_args(query, dates)
      times = query.scan(TIME_REGEX).map { |h, m| "#{h}:#{m}" }
      all_day = times.size < 2 && !query.match?(/\bpermess/i)
      {
        record_type: query.match?(/\bpermess/i) ? 'time_off' : 'vacation',
        all_day: all_day,
        start_date: dates.first,
        end_date: dates[1] || dates.first,
        start_time: all_day ? nil : (times[0] || '09:00'),
        end_time: all_day ? nil : (times[1] || '11:00')
      }
    end

    def format_leave_result(result)
      case result['status']
      when 'preview_ready'
        p = result['preview']
        "Ho preparato l'anteprima della richiesta (#{p['record_type']}) dal #{p['start_date']} al #{p['end_date']}. " \
          'Controlla i dettagli nel riepilogo qui sotto e conferma se desideri inviarla.'
      when 'policy_denied', 'duplicate_request', 'validation_failed', 'profile_incomplete', 'service_not_enabled'
        result['message']
      else
        "Non è stato possibile preparare l'anteprima della richiesta."
      end
    end

    def handle_attendance_intent(query, tools)
      tool = find_tool(tools, ChatTools::GetAttendanceOverviewTool)
      return 'Non posso accedere ai dati presenze in questo momento.' unless tool

      focus = query.match?(/\brichieste\b/i) ? 'requests' : 'balances'
      overview = JSON.parse(tool.execute(focus: focus))
      sim_note = overview.dig('balances', 'simulated') ? ' (dati simulati di test)' : ''
      "Ecco i tuoi dati presenze aggiornati#{sim_note} nel riquadro riepilogativo."
    end

    def handle_manual_intent(query, tools)
      tool = find_tool(tools, ChatTools::SearchProductManualTool)
      return abstention_reply unless tool

      res = JSON.parse(tool.execute(query: query))
      res['found'] ? format_rag_reply(res['snippets']) : abstention_reply
    end

    def handle_policy_intent(query, tools)
      tool = find_tool(tools, ChatTools::SearchCompanyPolicyTool)
      res = tool ? JSON.parse(tool.execute(query: query)) : { 'found' => false }
      return format_rag_reply(res['snippets']) if res['found']

      abstention_reply
    end

    def format_rag_reply(snippets)
      lead = Array(snippets).first&.dig('content').to_s.truncate(260)
      "In base alla documentazione disponibile: #{lead}"
    end

    def abstention_reply
      'Non ho trovato risposte sufficientemente pertinenti nei regolamenti aziendali o nei manuali NEXUM disponibili.'
    end

    def find_tool(tools, klass)
      tools.find { |t| t.is_a?(klass) }
    end
  end
end
