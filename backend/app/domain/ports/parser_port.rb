# frozen_string_literal: true

module Ports
  # Porta per l'estrazione asincrona PDF -> Markdown (Docling Serve).
  module ParserPort
    class Error < StandardError; end
    class TransientError < Error; end
    class PermanentError < Error; end

    def submit(_io, filename:)
      raise NotImplementedError, "#{self.class}#submit non implementato (#{filename})"
    end

    def status(_task_id)
      raise NotImplementedError, "#{self.class}#status non implementato"
    end

    def markdown(_task_id)
      raise NotImplementedError, "#{self.class}#markdown non implementato"
    end
  end
end
