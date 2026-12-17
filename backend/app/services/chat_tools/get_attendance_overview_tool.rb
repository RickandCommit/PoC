# frozen_string_literal: true

module ChatTools
  class GetAttendanceOverviewTool < RubyLLM::Tool
    description 'Recupera saldi ferie/permessi, riepilogo annuale e lista richieste del dipendente da NEXUM.'

    param :year, type: :integer, desc: 'Anno di riferimento (opzionale)', required: false
    param :status, type: :string, desc: 'Filtro stato richieste: pending, approved, rejected', required: false
    param :record_type, type: :string, desc: 'Filtro tipologia: vacation, time_off, sick_leave, overtime',
                        required: false
    param :focus, type: :string, desc: 'balances o requests', required: false

    def initialize(context:, overview_service:)
      super()
      @context = context
      @overview_service = overview_service
    end

    def execute(year: nil, status: nil, record_type: nil, focus: 'balances')
      @context.capability = 'personal_data'
      @context.attendance_focus = focus.to_s == 'requests' ? :requests : :balances
      overview = @overview_service.call(
        employee_ref: @context.session.employee_ref,
        time_zone: @context.session.time_zone,
        filters: { year: year, status: status, record_type: record_type }.compact
      )
      @context.attendance = overview
      overview.to_json
    end
  end
end
