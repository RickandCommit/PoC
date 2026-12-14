# frozen_string_literal: true

# Risolve identità dipendente (employee_ref opaco NEXUM) e fuso orario IANA della sede.
class EmployeeContextResolver
  DEFAULT_TIME_ZONE = 'Europe/Rome'
  FALLBACK_EMPLOYEE_REF = 'emp-poc-001'

  def initialize(nexum_port: NexumHttpAdapter.new)
    @nexum_port = nexum_port
    @mutex = Mutex.new
    @cache = {}
  end

  def resolve(headers: {})
    if headers['X-Employee-Ref'].present?
      return { employee_ref: headers['X-Employee-Ref'],
               time_zone: headers['X-Time-Zone'].presence || DEFAULT_TIME_ZONE }
    end

    criteria = lookup_criteria(headers)
    if criteria.empty? || !credentials_present?
      return { employee_ref: FALLBACK_EMPLOYEE_REF,
               time_zone: DEFAULT_TIME_ZONE }
    end

    cached_lookup(criteria)
  end

  private

  def lookup_criteria(headers)
    return { email: headers['X-Employee-Email'] } if headers['X-Employee-Email'].present?
    return { employee_id: headers['X-Employee-Code'] } if headers['X-Employee-Code'].present?
    return { fiscal_code: headers['X-Employee-Fiscal-Code'] } if headers['X-Employee-Fiscal-Code'].present?

    env_lookup_criteria
  end

  def env_lookup_criteria
    return { email: ENV['NEXUM_DEFAULT_EMPLOYEE_EMAIL'] } if ENV['NEXUM_DEFAULT_EMPLOYEE_EMAIL'].present?
    return { employee_id: ENV['NEXUM_DEFAULT_EMPLOYEE_ID'] } if ENV['NEXUM_DEFAULT_EMPLOYEE_ID'].present?
    return { fiscal_code: ENV['NEXUM_DEFAULT_FISCAL_CODE'] } if ENV['NEXUM_DEFAULT_FISCAL_CODE'].present?

    {}
  end

  def credentials_present?
    ENV['NEXUM_CLIENT_ID'].present? && ENV['NEXUM_CLIENT_SECRET'].present?
  end

  def cached_lookup(criteria)
    @mutex.synchronize do
      return @cache[criteria] if @cache.key?(criteria)
    end
    employee = @nexum_port.lookup_employee(criteria)
    resolved = { employee_ref: employee.fetch(:id), time_zone: employee.fetch(:time_zone, DEFAULT_TIME_ZONE) }
    @mutex.synchronize { @cache[criteria] = resolved }
  end
end
