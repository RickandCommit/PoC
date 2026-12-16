# frozen_string_literal: true

# Adapter HTTP verso API NEXUM v0.8 (`backend-dev.nexum.team` via .env o stub WebMock in test).
class NexumHttpAdapter
  include Ports::NexumPort

  MAX_PAGES = 20

  def initialize(base_url: ENV.fetch('NEXUM_BASE_URL', 'https://backend-dev.nexum.team'),
                 client_id: ENV.fetch('NEXUM_CLIENT_ID', ''),
                 client_secret: ENV.fetch('NEXUM_CLIENT_SECRET', ''),
                 sleeper: ->(sec) { sleep(sec) })
    conn = build_connection(base_url)
    token_mgr = Nexum::TokenManager.new(connection: conn, client_id: client_id, client_secret: client_secret)
    @executor = Nexum::HttpExecutor.new(connection: conn, token_manager: token_mgr, sleeper: sleeper)
  end

  def lookup_employee(params)
    body = params.slice(:employee_id, :fiscal_code, :email).compact_blank
    resp = @executor.with_system_auth do |tok|
      @executor.request(:post, '/v3/integrations/employees/lookup', token: tok, body: body)
    end
    data = @executor.parse_response!(resp)
    { id: data.fetch('id'), name: data['name'], surname: data['surname'],
      employee_id: data['employee_id'], time_zone: data.fetch('time_zone'), x_request_id: resp.headers['x-request-id'] }
  end

  def fetch_balances(employee_ref:, year: nil)
    params = year.present? ? { year: year } : {}
    resp = @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:get, '/v3/integrations/attendance/balances', token: tok, params: params)
    end
    return @executor.unavailable_section('balances_unavailable', resp) if resp.status == 501

    NexumResponseMapper.map_balances(@executor.parse_response!(resp), x_request_id: resp.headers['x-request-id'])
  end

  def fetch_summary(employee_ref:, **filters)
    params = filters.slice(:from, :to, :record_type).compact_blank
    resp = @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:get, '/v3/integrations/attendance/summary', token: tok, params: params)
    end
    return @executor.unavailable_section('summary_unavailable', resp) if resp.status == 501

    NexumResponseMapper.map_summary(@executor.parse_response!(resp), x_request_id: resp.headers['x-request-id'])
  end

  def list_requests(employee_ref:, **filters)
    items, last_resp = collect_requests_pages(employee_ref, filters)
    { available: true, items: items, pagination: { page: 1, per_page: [items.size, 100].max, total_pages: 1 },
      x_request_id: last_resp&.headers&.dig('x-request-id') }
  end

  def fetch_request(employee_ref:, request_id:)
    resp = @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:get, "/v3/integrations/attendance/requests/#{request_id}", token: tok)
    end
    NexumResponseMapper.map_request(@executor.parse_response!(resp)).merge(x_request_id: resp.headers['x-request-id'])
  end

  def preview_request(employee_ref:, payload:)
    resp = @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:post, '/v3/integrations/attendance/requests/preview', token: tok, body: payload)
    end
    @executor.parse_response!(resp).merge('x_request_id' => resp.headers['x-request-id'])
  end

  def create_request(employee_ref:, payload:, idempotency_key:)
    resp = @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:post, '/v3/integrations/attendance/requests',
                        token: tok, body: payload, headers: { 'Idempotency-Key' => idempotency_key })
    end
    { request: NexumResponseMapper.map_created_request(@executor.parse_response!(resp)),
      replayed: resp.headers['idempotent-replayed'].to_s.casecmp('true').zero?,
      x_request_id: resp.headers['x-request-id'] }
  end

  def fetch_holidays(employee_ref:, from:, to:)
    resp = @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:get, '/v3/integrations/attendance/holidays', token: tok, params: { from: from, to: to })
    end
    @executor.parse_response!(resp).fetch('data', [])
  end

  private

  def build_connection(base_url)
    Faraday.new(url: base_url) do |f|
      f.request :json
      f.response :json, content_type: /\bjson/
      f.options.open_timeout = 5
      f.options.timeout = 15
    end
  end

  def collect_requests_pages(employee_ref, filters)
    items = []
    page = 1
    last_resp = nil
    while page && page <= MAX_PAGES
      last_resp = fetch_requests_page(employee_ref, filters, page)
      data = @executor.parse_response!(last_resp)
      items.concat(Array(data['data']).map { |row| NexumResponseMapper.map_request(row) })
      page = data.dig('pagination', 'next_page')
    end
    [items, last_resp]
  end

  def fetch_requests_page(employee_ref, filters, page)
    params = filters.slice(:record_type, :status, :from, :to, :sort).compact_blank.merge(page: page, per_page: 100)
    @executor.with_employee_auth(employee_ref) do |tok|
      @executor.request(:get, '/v3/integrations/attendance/requests', token: tok, params: params)
    end
  end
end
