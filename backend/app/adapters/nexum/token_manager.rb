# frozen_string_literal: true

module Nexum
  # Gestisce autenticazione 3-step NEXUM v0.8 (token sistema 60m + token dipendente 15m) con Mutex in memoria.
  class TokenManager
    SYSTEM_SKEW_SECONDS = 60
    EMPLOYEE_SKEW_SECONDS = 30

    def initialize(connection:, client_id:, client_secret:, clock: -> { Time.current })
      @connection = connection
      @client_id = client_id
      @client_secret = client_secret
      @clock = clock
      @mutex = Mutex.new
      @system_token = nil
      @employee_tokens = {}
    end

    def system_token(force_refresh: false)
      @mutex.synchronize do
        return @system_token[:token] if !force_refresh && valid_entry?(@system_token, SYSTEM_SKEW_SECONDS)

        @system_token = fetch_system_token!
        @system_token[:token]
      end
    end

    def employee_token(employee_id, force_refresh: false)
      @mutex.synchronize do
        entry = @employee_tokens[employee_id]
        return entry[:token] if !force_refresh && valid_entry?(entry, EMPLOYEE_SKEW_SECONDS)

        @employee_tokens[employee_id] = fetch_employee_token!(employee_id)
        @employee_tokens[employee_id][:token]
      end
    end

    def invalidate_employee!(employee_id)
      @mutex.synchronize { @employee_tokens.delete(employee_id) }
    end

    def invalidate_system!
      @mutex.synchronize do
        @system_token = nil
        @employee_tokens.clear
      end
    end

    private

    def valid_entry?(entry, skew)
      entry.present? && entry[:expires_at] > (@clock.call + skew)
    end

    def fetch_system_token!
      raise Nexum::UnavailableError, 'Credenziali NEXUM non configurate' if @client_id.blank? || @client_secret.blank?

      resp = @connection.post('/oauth/token',
                              { grant_type: 'client_credentials', client_id: @client_id,
                                client_secret: @client_secret })
      handle_system_token_response(resp)
    rescue Faraday::Error => e
      raise Nexum::UnavailableError, "Connessione NEXUM oauth/token fallita: #{e.class}"
    end

    def handle_system_token_response(resp)
      if resp.status == 401
        raise Nexum::ApiError.new(http_status: 401, code: 'invalid_client',
                                  x_request_id: resp.headers['x-request-id'])
      end
      raise Nexum::UnavailableError, "NEXUM oauth/token #{resp.status}" unless resp.success?

      build_token_entry(resp.body)
    end

    def fetch_employee_token!(employee_id)
      token = fetch_system_token_unlocked
      resp = post_employee_token(employee_id, token)
      if resp.status == 401
        @system_token = fetch_system_token!
        resp = post_employee_token(employee_id, @system_token[:token])
      end
      handle_employee_token_response(resp)
    rescue Faraday::Error => e
      raise Nexum::UnavailableError, "Connessione NEXUM employee token fallita: #{e.class}"
    end

    def post_employee_token(employee_id, sys_token)
      @connection.post("/v3/integrations/employees/#{employee_id}/tokens") do |req|
        req.headers['Authorization'] = "Bearer #{sys_token}"
        req.headers['traceparent'] = "00-#{SecureRandom.hex(16)}-#{SecureRandom.hex(8)}-01"
      end
    end

    def handle_employee_token_response(resp)
      return build_token_entry(resp.body) if resp.success?
      raise Nexum::UnavailableError, "NEXUM employee token #{resp.status}" if resp.status >= 500

      body = resp.body.is_a?(Hash) ? resp.body : {}
      raise Nexum::ApiError.new(http_status: resp.status, code: body['code'] || 'employee_token_failed',
                                x_request_id: resp.headers['x-request-id'], body: body)
    end

    def fetch_system_token_unlocked
      return @system_token[:token] if valid_entry?(@system_token, SYSTEM_SKEW_SECONDS)

      @system_token = fetch_system_token!
      @system_token[:token]
    end

    def build_token_entry(body)
      { token: body.fetch('access_token'), expires_at: @clock.call + body.fetch('expires_in', 900).to_i }
    end
  end
end
