# frozen_string_literal: true

module Api
  module V1
    module Chat
      class SessionsController < ApplicationController
        def create
          ctx = resolve_employee_context
          session = open_fresh_session!(ctx)
          render json: { session_id: session.id, started_at: session.started_at.iso8601 }, status: :created
        end

        def current
          session = current_or_create_active_session
          messages = session.messages.where(role: %w[user assistant]).order(:id)
                            .map { |msg| ChatMessageSerializer.session_message(msg) }
          render json: { session_id: session.id, started_at: session.started_at.iso8601, messages: messages },
                 status: :ok
        end

        private

        def open_fresh_session!(ctx)
          ActiveRecord::Base.transaction do
            ChatSession.active.where(employee_ref: ctx[:employee_ref]).find_each do |existing|
              existing.update!(status: 'closed', closed_at: Time.current)
            end
            ChatSession.create!(employee_ref: ctx[:employee_ref], time_zone: ctx[:time_zone],
                                status: 'active', started_at: Time.current)
          end
        end
      end
    end
  end
end
