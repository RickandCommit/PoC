# frozen_string_literal: true

Rails.application.config.middleware.insert_before 0, Rack::Cors do
  allow do
    origins ENV.fetch('FRONTEND_ORIGIN', 'http://localhost:4200')

    resource '*',
             headers: :any,
             expose: %w[Idempotent-Replayed],
             methods: %i[get post put patch delete options head]
  end
end
