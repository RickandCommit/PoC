# frozen_string_literal: true

module Ports
  # Porta verso le API NEXUM v0.8 (OAuth 2-step, lookup, saldi, riepilogo, richieste, festivita).
  module NexumPort
    class Error < StandardError; end
    class UnavailableError < Error; end

    def lookup_employee(_params)
      raise NotImplementedError, "#{self.class}#lookup_employee non implementato"
    end

    def fetch_balances(employee_ref:, year: nil)
      raise NotImplementedError, "#{self.class}#fetch_balances non implementato (#{employee_ref}, #{year})"
    end

    def fetch_summary(employee_ref:, **filters)
      raise NotImplementedError, "#{self.class}#fetch_summary non implementato (#{employee_ref}, #{filters.keys})"
    end

    def list_requests(employee_ref:, **filters)
      raise NotImplementedError, "#{self.class}#list_requests non implementato (#{employee_ref}, #{filters.keys})"
    end

    def fetch_request(employee_ref:, request_id:)
      raise NotImplementedError, "#{self.class}#fetch_request non implementato (#{employee_ref}, #{request_id})"
    end

    def preview_request(employee_ref:, payload:)
      raise NotImplementedError, "#{self.class}#preview_request non implementato (#{employee_ref}, #{payload.keys})"
    end

    def create_request(employee_ref:, payload:, idempotency_key:)
      raise NotImplementedError,
            "#{self.class}#create_request non implementato (#{employee_ref}, #{payload.keys}, #{idempotency_key})"
    end

    def fetch_holidays(employee_ref:, from:, to:)
      raise NotImplementedError, "#{self.class}#fetch_holidays non implementato (#{employee_ref}, #{from}..#{to})"
    end
  end
end
