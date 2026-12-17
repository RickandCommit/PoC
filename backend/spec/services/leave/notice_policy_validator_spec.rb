# frozen_string_literal: true

require 'rails_helper'

RSpec.describe Leave::NoticePolicyValidator do
  let(:validator) { described_class.new }
  let(:ref_date) { Date.new(2026, 12, 14) } # Lunedi

  it 'allows <= 2 days vacation and time_off with >= 7 calendar days notice' do
    short_vac = validator.validate(record_type: 'vacation', all_day: true,
                                   start_date: '2026-12-21', end_date: '2026-12-22', reference_date: ref_date)
    perm = validator.validate(record_type: 'time_off', all_day: false, start_date: '2026-12-21',
                              end_date: '2026-12-21', start_time: '09:00', end_time: '11:00', reference_date: ref_date)

    expect(short_vac[:allowed]).to be(true)
    expect(perm[:allowed]).to be(true)
  end

  it 'denies <= 2 days vacation with 6 days notice and > 2 days vacation with < 30 days notice' do
    too_late_short = validator.validate(record_type: 'vacation', all_day: true,
                                        start_date: '2026-12-20', end_date: '2026-12-21', reference_date: ref_date)
    too_late_long = validator.validate(record_type: 'vacation', all_day: true,
                                       start_date: '2027-01-05', end_date: '2027-01-08', reference_date: ref_date)

    expect(too_late_short).to include(allowed: false, rule: 'notice_7_days')
    expect(too_late_long).to include(allowed: false, rule: 'notice_30_days')
    expect(too_late_long.dig(:citation, :source_kind)).to eq('company_policy')
  end

  it 'rejects notes longer than 255 characters' do
    res = validator.validate(record_type: 'vacation', all_day: true, start_date: '2027-02-01',
                             end_date: '2027-02-02', notes: 'x' * 256, reference_date: ref_date)

    expect(res[:allowed]).to be(false)
    expect(res[:code]).to eq('validation_failed')
    expect(res[:fields]).to have_key('notes')
  end
end
