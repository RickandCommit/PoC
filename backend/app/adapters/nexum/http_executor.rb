# frozen_string_literal: true

require 'securerandom'

module Nexum
  # Esecutore HTTP con retry/backoff (max 3), gestione Retry-After, rinnovo token su 401 e traceparent W3C.
  class HttpExecutor
    MAX_ATTEMPTS = 3
    RETRYABLE_STATUSES = [429, 500].freeze

    def initialize(connection:, token_manager:, sleeper: ->(sec) { sleep(sec) })
      @connection = connection
      @token_manager = token_manager
      @sleeper = sleeper
    end

    def with_system_auth(&)
      execute_with_retry(auth_refresh: -> { @token_manager.invalidate_system! }) do
        yield @token_manager.system_token
      end
    end

    def with_employee_auth(employee_id, &)
      execute_with_retry(auth_refresh: -> { @token_manager.invalidate_employee!(employee_id) }) do
        yield @token_manager.employee_token(employee_id)
      end
    end

    def request(method, path, token:, **opts)
      @connection.public_send(method, path) do |req|
        apply_headers(req, token, opts[:headers] || {})
        req.params.update(opts[:params]) if opts[:params].present?
        req.body = opts[:body] if opts[:body].present?
      end
    end

    def apply_headers(req, token, extra_headers)
      req.headers['Authorization'] = "Bearer #{token}"
      req.headers['traceparent'] = "00-#{SecureRandom.hex(16)}-#{SecureRandom.hex(8)}-01"
      extra_headers.each { |k, v| req.headers[k] = v if v.present? }
    end

    def parse_response!(resp)
      return resp.body if resp.success?

      body = resp.body.is_a?(Hash) ? resp.body : {}
      raise Nexum::UnavailableError, "NEXUM #{resp.status}" if resp.status >= 500

      raise Nexum::ApiError.new(http_status: resp.status, code: body['code'] || 'nexum_error',
                                x_request_id: resp.headers['x-request-id'], body: body)
    end

    def unavailable_section(default_reason, resp)
      code = resp.body.is_a?(Hash) ? resp.body['code'] : nil
      { available: false, simulated: false, reason: code || default_reason, items: [],
        x_request_id: resp.headers['x-request-id'] }
    end

    private

    def execute_with_retry(auth_refresh:, &)
      attempt = 0
      loop do
        attempt += 1
        resp = perform_attempt_or_retry(attempt, auth_refresh, &)
        next unless resp
        return resp unless retryable_response?(resp) && attempt < MAX_ATTEMPTS

        wait_before_retry(resp, attempt)
      end
    end

    def perform_attempt_or_retry(attempt, auth_refresh, &)
      perform_attempt(auth_refresh, &)
    rescue Faraday::Error => e
      raise Nexum::UnavailableError, "NEXUM irraggiungibile: #{e.class}" if attempt >= MAX_ATTEMPTS

      @sleeper.call(backoff_seconds(attempt))
      nil
    end

    def perform_attempt(auth_refresh)
      resp = yield
      return resp unless resp.status == 401

      auth_refresh.call
      yield
    end

    def retryable_response?(resp)
      return true if RETRYABLE_STATUSES.include?(resp.status)
      return false unless resp.status == 409 && resp.body.is_a?(Hash)

      resp.body['code'] == 'idempotency_request_in_progress'
    end

    def wait_before_retry(resp, attempt)
      retry_after = resp.headers['retry-after'].to_i
      @sleeper.call(retry_after.positive? ? retry_after : backoff_seconds(attempt))
    end

    def backoff_seconds(attempt)
      0.25 * (2**(attempt - 1))
    end
  end
end
