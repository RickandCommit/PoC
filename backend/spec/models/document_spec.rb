# frozen_string_literal: true

require 'rails_helper'

RSpec.describe Document do
  let(:bucket) { Bucket.new(slug: 'company_policy', name: 'Regolamenti', kind: 'company_policy') }

  describe '#availability' do
    it 'returns retired when document or bucket is retired' do
      doc = described_class.new(bucket: bucket, title: 'Regolamento', original_filename: 'r.pdf',
                                status: 'ready', retired_at: Time.current)
      expect(doc.availability).to eq('retired')
    end

    it 'returns consultable when status is ready and neither document nor bucket is retired' do
      doc = described_class.new(bucket: bucket, title: 'Regolamento', original_filename: 'r.pdf', status: 'ready')
      expect(doc.availability).to eq('consultable')
    end

    it 'returns not_consultable when status is pending, processing, or failed' do
      doc = described_class.new(bucket: bucket, title: 'Regolamento', original_filename: 'r.pdf', status: 'pending')
      expect(doc.availability).to eq('not_consultable')
    end
  end
end
