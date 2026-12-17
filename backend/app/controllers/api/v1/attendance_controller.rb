# frozen_string_literal: true

module Api
  module V1
    class AttendanceController < ApplicationController
      def overview
        ctx = resolve_employee_context
        result = AttendanceOverviewService.new.call(
          employee_ref: ctx[:employee_ref],
          time_zone: ctx[:time_zone],
          filters: overview_params.to_h.symbolize_keys
        )
        render json: result, status: :ok
      rescue AttendanceOverviewService::InvalidFilterError => e
        render_api_error(code: e.code, message: e.message, status: :unprocessable_content)
      end

      private

      def overview_params
        params.permit(:year, :from, :to, :status, :record_type)
      end
    end
  end
end
