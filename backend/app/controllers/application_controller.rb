# frozen_string_literal: true

class ApplicationController < ActionController::API
  private

  # Formato unico di errore verso Angular (architettura_poc.md §4.1):
  # mai esporre token, HTTP status di NEXUM, stack trace o JSON upstream.
  def render_api_error(code:, message:, status:, **extra)
    render json: { error: { code: code, message: message, **extra } }, status: status
  end

  def resolve_employee_context
    @resolve_employee_context ||= EmployeeContextResolver.new.resolve(headers: request.headers)
  end

  def current_or_create_active_session
    ctx = resolve_employee_context
    session = ChatSession.active.where(employee_ref: ctx[:employee_ref]).order(started_at: :desc).first
    return session if session

    ChatSession.create!(
      employee_ref: ctx[:employee_ref],
      time_zone: ctx[:time_zone],
      status: 'active',
      started_at: Time.current
    )
  end
end
