# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Api::V1::Backoffice::Documents' do
  let!(:policy_bucket) do
    Bucket.find_or_create_by!(slug: 'company_policy') do |b|
      b.name = 'Regolamenti aziendali'
      b.kind = 'company_policy'
    end
  end

  describe 'GET /api/v1/backoffice/documents' do
    it 'filters documents by bucket and status' do
      Document.create!(bucket: policy_bucket, title: 'Regolamento', original_filename: 'r.pdf', status: 'ready')
      get '/api/v1/backoffice/documents', params: { bucket: 'company_policy', status: 'ready' }

      expect(response).to have_http_status(:ok)
      docs = response.parsed_body['documents']
      expect(docs.size).to eq(1)
      expect(docs.first['availability']).to eq('consultable')
    end

    it 'returns 403 forbidden when X-User-Role is employee' do
      get '/api/v1/backoffice/documents', headers: { 'X-User-Role' => 'employee' }

      expect(response).to have_http_status(:forbidden)
      expect(response.parsed_body.dig('error', 'code')).to eq('forbidden')
    end
  end

  describe 'POST /api/v1/backoffice/documents' do
    it 'accepts valid PDF, attaches ActiveStorage blob, and enqueues ConvertJob' do
      pdf = Rack::Test::UploadedFile.new(StringIO.new("%PDF-1.4\n%test\n"), 'application/pdf',
                                         original_filename: 'reg.pdf')

      expect do
        post '/api/v1/backoffice/documents', params: { bucket: 'company_policy', title: 'Regolamento', file: pdf }
      end.to have_enqueued_job(Documents::ConvertJob)

      expect(response).to have_http_status(:accepted)
      expect(response.parsed_body.dig('document', 'status')).to eq('pending')
    end

    it 'creates version 2 when replaces_document_id is provided and keeps v1 consultable' do
      v1 = Document.create!(bucket: policy_bucket, title: 'Regolamento', original_filename: 'v1.pdf',
                            status: 'ready', version: 1, ready_at: 1.day.ago)
      pdf = Rack::Test::UploadedFile.new(StringIO.new("%PDF-1.4\n%v2\n"), 'application/pdf',
                                         original_filename: 'v2.pdf')

      post '/api/v1/backoffice/documents',
           params: { bucket: 'company_policy', title: 'Regolamento', file: pdf, replaces_document_id: v1.id }

      expect(response).to have_http_status(:accepted)
      expect(response.parsed_body.dig('document', 'version')).to eq(2)
      expect(v1.reload.availability).to eq('consultable')
    end

    it 'rejects non-PDF, spoofed .pdf extension, empty file, oversized file, and invalid bucket' do
      spoofed = Rack::Test::UploadedFile.new(StringIO.new('not a pdf'), 'application/pdf',
                                             original_filename: 'fake.pdf')
      post '/api/v1/backoffice/documents', params: { bucket: 'company_policy', file: spoofed }
      expect(response).to have_http_status(:unsupported_media_type)

      post '/api/v1/backoffice/documents', params: { bucket: 'company_policy' }
      expect(response.parsed_body.dig('error', 'code')).to eq('empty_or_unreadable')

      post '/api/v1/backoffice/documents', params: { bucket: 'invalid_bucket' }
      expect(response.parsed_body.dig('error', 'code')).to eq('bucket_unknown')
    end

    it 'rejects files larger than 10 MB with 413 file_too_large' do
      oversized = "%PDF-1.4\n#{'a' * (10 * 1024 * 1024)}"
      pdf = Rack::Test::UploadedFile.new(StringIO.new(oversized), 'application/pdf', original_filename: 'big.pdf')

      post '/api/v1/backoffice/documents', params: { bucket: 'company_policy', file: pdf }
      expect(response).to have_http_status(:content_too_large)
      expect(response.parsed_body.dig('error', 'code')).to eq('file_too_large')
    end
  end
end
