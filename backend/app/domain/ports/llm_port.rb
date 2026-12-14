# frozen_string_literal: true

module Ports
  # Porta per orchestrazione LLM (chat/tool use) e generazione embedding Bedrock.
  module LlmPort
    EMBEDDING_DIMENSIONS = 1024

    class Error < StandardError; end
    class ThrottledError < Error; end
    class UnavailableError < Error; end

    def generate_reply(messages:, tools: [], context: {})
      raise NotImplementedError,
            "#{self.class}#generate_reply non implementato (#{messages.size}, #{tools.size}, #{context.keys.size})"
    end

    def embed_documents(texts)
      raise NotImplementedError, "#{self.class}#embed_documents non implementato (#{texts.size})"
    end

    def embed_query(text)
      raise NotImplementedError, "#{self.class}#embed_query non implementato (#{text.length})"
    end

    def embedding_model
      raise NotImplementedError, "#{self.class}#embedding_model non implementato"
    end

    def embedding_dimensions
      raise NotImplementedError, "#{self.class}#embedding_dimensions non implementato"
    end
  end
end
