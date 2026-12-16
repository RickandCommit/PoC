# frozen_string_literal: true

module Leave
  module Errors
    class ValidationError < StandardError
      attr_reader :code, :fields

      def initialize(message = 'Alcuni dati della richiesta non sono validi.', code: 'validation_failed', fields: {})
        @code = code
        @fields = fields
        super(message)
      end
    end

    class PolicyDeniedError < StandardError
      attr_reader :rule, :citation

      def initialize(message:, rule:, citation: nil)
        @rule = rule
        @citation = citation
        super(message)
      end
    end

    class DuplicateRequestError < StandardError
      attr_reader :existing_request

      def initialize(message = 'Risulta già registrata una richiesta identica per questo periodo.',
                     existing_request: nil)
        @existing_request = existing_request
        super(message)
      end
    end

    class PreviewMismatchError < StandardError
      attr_reader :updated_preview

      def initialize(updated_preview:,
                     message: 'Nel frattempo i dati sono cambiati. Controlla il riepilogo aggiornato.')
        @updated_preview = updated_preview
        super(message)
      end
    end

    class DraftNotConfirmableError < StandardError; end

    class ProfileIncompleteError < StandardError
      attr_reader :missing

      def initialize(missing: [])
        @missing = missing
        super("Il profilo presenze non è completo su NEXUM. Contatta l'amministrazione HR.")
      end
    end

    class ServiceNotEnabledError < StandardError; end
    class OutcomeUnconfirmedError < StandardError; end
    class InternalBugError < StandardError; end

    class InvalidIdempotencyKeyError < StandardError
      attr_reader :code

      def initialize(code:, message:)
        @code = code
        super(message)
      end
    end
  end
end
