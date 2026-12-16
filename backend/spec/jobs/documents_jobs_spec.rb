# frozen_string_literal: true

require 'rails_helper'

RSpec.describe 'Documents Jobs' do
  let(:bucket) do
    Bucket.find_or_create_by!(slug: 'company_policy') do |b|
      b.name = 'Regolamenti'
      b.kind = 'company_policy'
    end
  end

  it 'converts PDF via DoclingAdapter and enqueues IndexJob' do
    doc = Document.create!(bucket: bucket, title: 'Regolamento', original_filename: 'reg.pdf', status: 'pending')
    doc.file.attach(io: StringIO.new("%PDF-1.4\nhello"), filename: 'reg.pdf', content_type: 'application/pdf')
    parser = instance_double(DoclingAdapter, submit: 't-99', status: :success,
                                             markdown: "<!-- page: 2 -->\n# Ferie\nPreavviso 7 giorni.")

    expect { Documents::ConvertJob.perform_now(doc, parser: parser) }.to have_enqueued_job(Documents::IndexJob)
    expect(doc.reload.converted_markdown).to include('Preavviso 7 giorni.')
    expect(doc.page_count).to eq(2)
  end

  it 're-enqueues poll when Docling is pending and marks failed on failure or timeout' do
    doc = Document.create!(bucket: bucket, title: 'Regolamento', original_filename: 'reg.pdf',
                           status: 'processing', docling_task_id: 't-1', processing_started_at: Time.current)
    pending_parser = instance_double(DoclingAdapter, status: :pending)
    expect { Documents::ConvertJob.perform_now(doc, parser: pending_parser) }.to have_enqueued_job(Documents::ConvertJob)

    failing_parser = instance_double(DoclingAdapter, status: :failure)
    Documents::ConvertJob.perform_now(doc, parser: failing_parser)
    expect(doc.reload.status).to eq('failed')
    expect(doc.error_code).to eq('conversion_failed')
  end

  it 'indexes document atomically, retires superseded document, and is idempotent on rerun' do
    old_doc = Document.create!(bucket: bucket, title: 'Regolamento', original_filename: 'reg_v1.pdf',
                               status: 'ready', version: 1, ready_at: 1.day.ago)
    new_doc = Document.create!(bucket: bucket, title: 'Regolamento', original_filename: 'reg_v2.pdf',
                               status: 'processing', version: 2, supersedes: old_doc,
                               converted_markdown: "# Ferie\nAlmeno 7 giorni solari.")

    Documents::IndexJob.perform_now(new_doc)
    Documents::IndexJob.perform_now(new_doc)

    expect(new_doc.reload.status).to eq('ready')
    expect(new_doc.document_chunks.count).to eq(1)
    expect(old_doc.reload.retired_at).not_to be_nil
  end

  it 'marks empty cleaned documents as failed in IndexJob without retiring old version' do
    old_doc = Document.create!(bucket: bucket, title: 'Regolamento', original_filename: 'v1.pdf',
                               status: 'ready', version: 1, ready_at: 1.day.ago)
    bad_doc = Document.create!(bucket: bucket, title: 'Vuoto', original_filename: 'v2.pdf',
                               status: 'processing', version: 2, supersedes: old_doc,
                               converted_markdown: "\u200B\nPagina 1 di 1")

    Documents::IndexJob.perform_now(bad_doc)

    expect(bad_doc.reload.status).to eq('failed')
    expect(bad_doc.error_code).to eq('no_text_extractable')
    expect(old_doc.reload.retired_at).to be_nil
  end

  it 'marks stuck processing documents as failed in ReaperJob' do
    stuck = Document.create!(bucket: bucket, title: 'Bloccato', original_filename: 'b.pdf',
                             status: 'processing', processing_started_at: 45.minutes.ago)

    Documents::ReaperJob.perform_now
    expect(stuck.reload.status).to eq('failed')
    expect(stuck.error_code).to eq('processing_timeout')
  end
end
