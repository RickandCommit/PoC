# frozen_string_literal: true

module ChatTools
  class SearchCompanyPolicyTool < RubyLLM::Tool
    description 'Cerca regole aziendali (ferie, permessi, malattia, orari, smart working) ' \
                'nei documenti di regolamento Eggon.'

    param :query, type: :string, desc: 'Domanda o termini di ricerca sul regolamento aziendale'

    def initialize(context:, retriever:)
      super()
      @context = context
      @retriever = retriever
    end

    def execute(query:)
      @context.capability = 'company_knowledge'
      result = @retriever.retrieve(query: query, bucket_kinds: ['company_policy'])
      return abstain_response if result[:abstained]

      @context.add_citations(result[:citations])
      { found: true, snippets: result[:chunks].map do |h|
        { section: h[:citation][:section], content: h[:chunk].content }
      end }.to_json
    end

    private

    def abstain_response
      @context.abstained = true if @context.citations.empty?
      { found: false, message: 'Nessuna informazione trovata nei regolamenti aziendali.' }.to_json
    end
  end
end
