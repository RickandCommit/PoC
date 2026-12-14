# frozen_string_literal: true

require 'active_support/core_ext/integer/time'

Rails.application.configure do
  config.enable_reloading = true
  config.eager_load = false
  config.consider_all_requests_local = true
  config.server_timing = true
  config.action_controller.perform_caching = false
  config.cache_store = :null_store
  config.active_storage.service = :local
  config.active_job.queue_adapter = :solid_queue
  config.active_support.deprecation = :log
  config.active_record.migration_error = :page_load
  config.active_record.verbose_query_logs = true
  config.hosts.clear
  config.secret_key_base = ENV.fetch('SECRET_KEY_BASE',
                                     'dev_secret_key_base_local_only_0123456789abcdef0123456789abcdef')
end
