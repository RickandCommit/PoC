# frozen_string_literal: true

module ChatTools
  # Stato deterministico catturato durante un turno conversazionale dall'esecuzione dei tool.
  class TurnContext
    attr_reader :session, :citations
    attr_accessor :attendance, :attendance_focus, :leave_preview, :policy_denied, :abstained, :capability

    def initialize(session:)
      @session = session
      @citations = []
      @attendance = nil
      @attendance_focus = :balances
      @leave_preview = nil
      @policy_denied = nil
      @abstained = false
      @capability = 'company_knowledge'
    end

    def add_citations(new_citations)
      Array(new_citations).each do |cit|
        next if @citations.any? { |c| c[:document_id] == cit[:document_id] && c[:section] == cit[:section] }

        @citations << cit
      end
    end
  end
end
