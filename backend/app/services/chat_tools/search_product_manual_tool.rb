# frozen_string_literal: true

module ChatTools
  class SearchProductManualTool < RubyLLM::Tool
    description "Cerca istruzioni d'uso e funzionalità della piattaforma NEXUM nei manuali utente."

    param :query, type: :string, desc: "Domanda operativa sull'utilizzo di NEXUM"

    def initialize(context:, retriever:)
      super()
      @context = context
      @retriever = retriever
    end

    def execute(query:)
      @context.capability = 'product_knowledge'
      result = @retriever.retrieve(query: query, bucket_kinds: ['product_manual'])
      return abstain_response if result[:abstained]

      @context.add_citations(result[:citations])
      { found: true, snippets: result[:chunks].map do |h|
        { section: h[:citation][:section], content: h[:chunk].content }
      end }.to_json
    end

    private

    def abstain_response
      @context.abstained = true if @context.citations.empty?
      { found: false, message: 'Nessuna istruzione trovata nel manuale NEXUM.' }.to_json
    end
  end
end
