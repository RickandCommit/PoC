# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::Health' do
  describe 'GET /up' do
    it 'returns 200 OK' do
      get '/up'
      expect(response).to have_http_status(:ok)
    end
  end

  describe 'GET /api/v1/health' do
    it 'reports ok status with database and pgvector enabled' do
      get '/api/v1/health'

      expect(response).to have_http_status(:ok)
      body = response.parsed_body
      expect(body['status']).to eq('ok')
      expect(body['database']).to eq('ok')
      expect(body['pgvector']).to be(true)
    end

    it 'returns 503 without leaking stack traces when database fails' do
      allow(ActiveRecord::Base.connection).to receive(:execute).and_call_original
      allow(ActiveRecord::Base.connection).to receive(:execute)
        .with('SELECT 1')
        .and_raise(ActiveRecord::ConnectionNotEstablished, 'secret host detail')

      get '/api/v1/health'

      expect(response).to have_http_status(:service_unavailable)
      expect(response.parsed_body.dig('error', 'code')).to eq('database_unavailable')
      expect(response.body).not_to include('secret host detail')
    end
  end
end
