# frozen_string_literal: true

module Nexum
  class ApiError < Error
    attr_reader :http_status, :code, :x_request_id, :body

    def initialize(http_status:, code:, x_request_id: nil, body: {})
      @http_status = http_status
      @code = code
      @x_request_id = x_request_id
      @body = body || {}
      super("NEXUM API error #{http_status} (#{code})")
    end

    def errors
      body['errors'] || {}
    end

    def missing
      Array(body['missing'])
    end

    def existing_request_id
      body['existing_request_id']
    end

    def max_days
      body['max_days']
    end
  end
end
