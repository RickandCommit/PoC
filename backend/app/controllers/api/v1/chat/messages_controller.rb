# frozen_string_literal: true

module Api
  module V1
    module Chat
      class MessagesController < ApplicationController
        def create
          session_id = params[:session_id].to_s.strip
          message = params[:message].to_s.strip
          return missing_params_error if session_id.empty? || message.empty?

          render json: ChatOrchestrator.new.reply(session_id: session_id, message: message), status: :ok
        rescue ActiveRecord::RecordNotFound, Ports::LlmPort::UnavailableError, Ports::NexumPort::UnavailableError => e
          render_chat_error(e)
        end

        private

        def render_chat_error(error)
          case error
          when ActiveRecord::RecordNotFound
            render_api_error(code: 'session_not_found', message: 'Sessione di chat non trovata.', status: :not_found)
          when Ports::LlmPort::UnavailableError
            render_api_error(code: 'llm_unavailable', status: :service_unavailable,
                             message: 'Il servizio di risposta automatica non è al momento disponibile.')
          when Ports::NexumPort::UnavailableError
            render_api_error(code: 'nexum_unavailable', status: :service_unavailable,
                             message: 'I servizi presenze NEXUM non sono al momento raggiungibili.')
          end
        end

        def missing_params_error
          render_api_error(code: 'validation_failed', message: 'session_id e message sono obbligatori.',
                           status: :unprocessable_content)
        end
      end
    end
  end
end
