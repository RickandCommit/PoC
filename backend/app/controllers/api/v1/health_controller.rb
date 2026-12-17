# frozen_string_literal: true

module Api
  module V1
    class HealthController < ApplicationController
      def show
        ActiveRecord::Base.connection.execute('SELECT 1')
        render json: {
          status: 'ok', database: 'ok', pgvector: pgvector_enabled?, nexum_mode: ENV.fetch('NEXUM_MODE', 'test')
        }, status: :ok
      rescue ActiveRecord::ActiveRecordError
        render_api_error(code: 'database_unavailable',
                         message: 'Servizio database momentaneamente non disponibile.',
                         status: :service_unavailable)
      end

      private

      def pgvector_enabled?
        result = ActiveRecord::Base.connection.select_value(
          "SELECT 1 FROM pg_extension WHERE extname = 'vector'"
        )
        result.to_i == 1
      end
    end
  end
end
