# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::Chat' do
  describe 'POST /api/v1/chat/sessions' do
    it 'closes previous active session and creates a new session' do
      old = ChatSession.create!(employee_ref: 'emp-poc-001', time_zone: 'Europe/Rome', status: 'active')
      post '/api/v1/chat/sessions'

      expect(response).to have_http_status(:created)
      expect(response.parsed_body.keys).to include('session_id', 'started_at')
      expect(old.reload.status).to eq('closed')
    end
  end

  describe 'GET /api/v1/chat/sessions/current' do
    it 'restores active session and persisted messages' do
      session = ChatSession.create!(employee_ref: 'emp-poc-001', time_zone: 'Europe/Rome', status: 'active')
      session.messages.create!(role: 'user', kind: 'info', content: 'Ciao')

      get '/api/v1/chat/sessions/current'

      expect(response).to have_http_status(:ok)
      expect(response.parsed_body['session_id']).to eq(session.id)
      expect(response.parsed_body['messages'].first['reply']).to eq('Ciao')
    end
  end

  describe 'POST /api/v1/chat/messages' do
    it 'returns 200 with DTO-aligned reply payload for an active session' do
      session = ChatSession.create!(employee_ref: 'emp-poc-001', time_zone: 'Europe/Rome', status: 'active')
      post '/api/v1/chat/messages', params: { session_id: session.id, message: 'Come funzionano le ferie?' }

      expect(response).to have_http_status(:ok)
      body = response.parsed_body
      expect(body['session_id']).to eq(session.id)
      expect(body.keys).to include('message_id', 'kind', 'reply', 'citations', 'balances', 'summary', 'leave_preview')
    end

    it 'returns 422 when params are missing and 404 when session is unknown' do
      post '/api/v1/chat/messages', params: { session_id: '', message: '' }
      expect(response).to have_http_status(:unprocessable_content)
      expect(response.parsed_body.dig('error', 'code')).to eq('validation_failed')

      post '/api/v1/chat/messages', params: { session_id: SecureRandom.uuid, message: 'ciao' }
      expect(response).to have_http_status(:not_found)
    end

    it 'returns 503 llm_unavailable and 503 nexum_unavailable on upstream failures' do
      session = ChatSession.create!(employee_ref: 'emp-poc-001', time_zone: 'Europe/Rome', status: 'active')
      orchestrator = instance_double(ChatOrchestrator)
      allow(ChatOrchestrator).to receive(:new).and_return(orchestrator)

      allow(orchestrator).to receive(:reply).and_raise(RubyLlmBedrockAdapter::UnavailableError, 'bedrock down')
      post '/api/v1/chat/messages', params: { session_id: session.id, message: 'ciao' }
      expect(response).to have_http_status(:service_unavailable)
      expect(response.parsed_body.dig('error', 'code')).to eq('llm_unavailable')

      allow(orchestrator).to receive(:reply).and_raise(Nexum::UnavailableError, 'nexum down')
      post '/api/v1/chat/messages', params: { session_id: session.id, message: 'saldi' }
      expect(response).to have_http_status(:service_unavailable)
      expect(response.parsed_body.dig('error', 'code')).to eq('nexum_unavailable')
    end
  end
end
