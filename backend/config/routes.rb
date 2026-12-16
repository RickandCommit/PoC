# frozen_string_literal: true

Rails.application.routes.draw do
  get 'up' => 'rails/health#show', as: :rails_health_check

  namespace :api do
    namespace :v1 do
      get 'health', to: 'health#show'

      namespace :chat do
        post 'sessions', to: 'sessions#create'
        get 'sessions/current', to: 'sessions#current'
        post 'messages', to: 'messages#create'
      end

      get 'attendance/overview', to: 'attendance#overview'

      post 'leave_requests/preview', to: 'leave_requests#preview'
      post 'leave_requests/confirm', to: 'leave_requests#confirm'

      namespace :backoffice do
        get 'documents', to: 'documents#index'
        post 'documents', to: 'documents#create'
      end
    end
  end
end
