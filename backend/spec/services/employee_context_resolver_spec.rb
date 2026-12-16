# frozen_string_literal: true

require 'rails_helper'

RSpec.describe EmployeeContextResolver do
  let(:nexum_port) { instance_double(NexumHttpAdapter) }
  let(:resolver) { described_class.new(nexum_port: nexum_port) }

  it 'uses X-Employee-Ref and X-Time-Zone headers directly when present' do
    ctx = resolver.resolve(headers: { 'X-Employee-Ref' => 'emp-99', 'X-Time-Zone' => 'Europe/London' })

    expect(ctx).to eq(employee_ref: 'emp-99', time_zone: 'Europe/London')
  end

  it 'falls back to default PoC employee when credentials are absent' do
    allow(ENV).to receive(:[]).and_call_original
    allow(ENV).to receive(:[]).with('NEXUM_CLIENT_ID').and_return('')
    allow(ENV).to receive(:[]).with('NEXUM_CLIENT_SECRET').and_return('')

    ctx = resolver.resolve(headers: { 'X-Employee-Email' => 'mario@example.com' })
    expect(ctx).to eq(employee_ref: 'emp-poc-001', time_zone: 'Europe/Rome')
  end

  it 'performs NEXUM lookup and caches result when credentials and email header are present' do
    allow(ENV).to receive(:[]).and_call_original
    allow(ENV).to receive(:[]).with('NEXUM_CLIENT_ID').and_return('cid')
    allow(ENV).to receive(:[]).with('NEXUM_CLIENT_SECRET').and_return('csec')
    allow(nexum_port).to receive(:lookup_employee).with({ email: 'mario@example.com' })
                                                  .and_return(id: 'nx-emp-42', time_zone: 'Europe/Rome')

    first = resolver.resolve(headers: { 'X-Employee-Email' => 'mario@example.com' })
    second = resolver.resolve(headers: { 'X-Employee-Email' => 'mario@example.com' })

    expect(first).to eq(employee_ref: 'nx-emp-42', time_zone: 'Europe/Rome')
    expect(second).to eq(first)
    expect(nexum_port).to have_received(:lookup_employee).once
  end
end
