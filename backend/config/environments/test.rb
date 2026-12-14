# frozen_string_literal: true

Rails.application.configure do
  config.enable_reloading = false
  config.eager_load = ENV['CI'].present?
  config.consider_all_requests_local = true
  config.action_controller.perform_caching = false
  config.cache_store = :null_store
  config.active_storage.service = :test
  config.active_job.queue_adapter = :test
  config.action_dispatch.show_exceptions = :rescuable
  config.action_controller.allow_forgery_protection = false
  config.active_support.deprecation = :stderr
  config.secret_key_base = ENV.fetch('SECRET_KEY_BASE',
                                     'test_secret_key_base_local_only_0123456789abcdef0123456789abcdef')
end
