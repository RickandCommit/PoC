# frozen_string_literal: true

require 'rails_helper'

RSpec.describe Nexum::HttpExecutor do
  let(:base_url) { 'https://nexum.test' }
  let(:sleeps) { [] }
  let(:connection) do
    Faraday.new(url: base_url) do |f|
      f.request :json
      f.response :json, content_type: /\bjson/
    end
  end
  let(:token_manager) do
    Nexum::TokenManager.new(connection: connection, client_id: 'cid', client_secret: 'csecret')
  end
  let(:executor) do
    described_class.new(connection: connection, token_manager: token_manager, sleeper: ->(s) { sleeps << s })
  end

  before do
    stub_request(:post, "#{base_url}/oauth/token").to_return(
      status: 200, headers: { 'Content-Type' => 'application/json' },
      body: { access_token: 'sys-1', token_type: 'Bearer', expires_in: 3600, created_at: 1 }.to_json
    )
    stub_request(:post, "#{base_url}/v3/integrations/employees/e1/tokens").to_return(
      status: 201, headers: { 'Content-Type' => 'application/json' },
      body: { access_token: 'emp-1', token_type: 'Bearer', expires_in: 900, created_at: 1, employee: 'e1' }.to_json
    )
  end

  it 'retries Faraday::TimeoutError at most 3 times and raises UnavailableError without infinite loop' do
    stub_request(:get, "#{base_url}/v3/integrations/attendance/balances").to_timeout

    expect do
      executor.with_employee_auth('e1') do |tok|
        executor.request(:get, '/v3/integrations/attendance/balances', token: tok)
      end
    end.to raise_error(Nexum::UnavailableError, /Faraday::ConnectionFailed|Faraday::TimeoutError/)
    expect(sleeps).to eq([0.25, 0.5])
  end

  it 'respects Retry-After on 409 idempotency_request_in_progress' do
    stub_request(:post, "#{base_url}/v3/integrations/attendance/requests").to_return(
      { status: 409, headers: { 'Retry-After' => '1', 'Content-Type' => 'application/json' },
        body: { code: 'idempotency_request_in_progress' }.to_json },
      { status: 201, headers: { 'Content-Type' => 'application/json' }, body: { id: 'ok' }.to_json }
    )

    resp = executor.with_employee_auth('e1') do |tok|
      executor.request(:post, '/v3/integrations/attendance/requests', token: tok)
    end
    expect(resp.status).to eq(201)
    expect(sleeps).to eq([1])
  end

  it 'refreshes employee token on 401 invalid_token and sends W3C traceparent' do
    stub_request(:get, "#{base_url}/v3/integrations/attendance/balances")
      .with(headers: { 'traceparent' => /\A00-[0-9a-f]{32}-[0-9a-f]{16}-01\z/ })
      .to_return(
        { status: 401, headers: { 'Content-Type' => 'application/json' }, body: { code: 'invalid_token' }.to_json },
        { status: 200, headers: { 'Content-Type' => 'application/json' }, body: { balances: [] }.to_json }
      )

    resp = executor.with_employee_auth('e1') do |tok|
      executor.request(:get, '/v3/integrations/attendance/balances', token: tok)
    end
    expect(resp.status).to eq(200)
    expect(WebMock).to have_requested(:post, "#{base_url}/v3/integrations/employees/e1/tokens").twice
  end

  it 'does not retry 401 on /oauth/token and raises ApiError on revoked credentials' do
    stub_request(:post, "#{base_url}/oauth/token").to_return(
      status: 401, headers: { 'Content-Type' => 'application/json', 'X-Request-Id' => 'xr-auth' },
      body: { path: '/oauth/token', time: '2026-12-14T08:00:00Z', status: 401, message: 'Unauthorized' }.to_json
    )

    expect { executor.with_system_auth { |_tok| nil } }
      .to raise_error(Nexum::ApiError) { |e| expect(e.http_status).to eq(401) }
    expect(WebMock).to have_requested(:post, "#{base_url}/oauth/token").once
  end

  it 'raises UnavailableError when employee token endpoint returns 500' do
    stub_request(:post, "#{base_url}/v3/integrations/employees/e1/tokens").to_return(status: 500)

    expect { token_manager.employee_token('e1') }.to raise_error(Nexum::UnavailableError)
  end
end
