# frozen_string_literal: true

require 'digest'

module Api
  module V1
    module Backoffice
      class DocumentsController < ApplicationController
        before_action :require_admin_role!

        def index
          render json: { documents: filtered_documents.map { |doc| DocumentSerializer.call(doc) } }, status: :ok
        end

        def create
          bucket = Bucket.active.find_by(slug: params[:bucket].to_s.strip)
          return render_bucket_error unless bucket
          return render_validation_error if upload_error

          doc = create_document_with_attachment!(bucket, params[:file])
          render json: { document: DocumentSerializer.call(doc) }, status: :accepted
        end

        private

        def require_admin_role!
          role = request.headers['X-User-Role'].to_s.strip.downcase
          return if role.blank? || role == 'admin'

          render_api_error(code: 'forbidden',
                           message: 'Operazione riservata agli amministratori HR.',
                           status: :forbidden)
        end

        def filtered_documents
          scope = Document.includes(:bucket).order(created_at: :desc)
          scope = scope.joins(:bucket).where(buckets: { slug: params[:bucket] }) if params[:bucket].present?
          params[:status].present? ? scope.where(status: params[:status]) : scope
        end

        def upload_error
          @upload_error ||= Ingestion::UploadValidator.new.call(params[:file])
        end

        def render_validation_error
          render_api_error(**upload_error)
        end

        def render_bucket_error
          render_api_error(code: 'bucket_unknown',
                           message: 'Bucket non valido: usare company_policy o product_manual.',
                           status: :unprocessable_content)
        end

        def create_document_with_attachment!(bucket, file)
          doc = build_document(bucket, file, find_superseded(bucket))
          attach_file(doc, file)
          doc.save!
          AuditLogger.new.record(capability: 'backoffice', operation: 'document.upload', outcome: 'success',
                                 details: { document_id: doc.id, bucket: bucket.slug, version: doc.version })
          doc
        end

        def find_superseded(bucket)
          return nil if params[:replaces_document_id].blank?

          bucket.documents.find_by(id: params[:replaces_document_id])
        end

        def build_document(bucket, file, superseded)
          filename = file.original_filename.to_s
          Document.new(
            bucket: bucket, supersedes: superseded, version: superseded ? superseded.version + 1 : 1,
            title: params[:title].presence || File.basename(filename, File.extname(filename)),
            original_filename: filename, status: 'pending', byte_size: file.size.to_i,
            checksum: compute_checksum(file), uploaded_by: params[:uploaded_by].presence || 'backoffice-admin'
          )
        end

        def attach_file(doc, file)
          io = file.respond_to?(:tempfile) ? file.tempfile : file
          io.rewind
          doc.file.attach(io: io, filename: file.original_filename.to_s, content_type: 'application/pdf')
        end

        def compute_checksum(file)
          io = file.respond_to?(:tempfile) ? file.tempfile : file
          io.rewind
          digest = Digest::SHA256.file(io.path).hexdigest if io.respond_to?(:path) && io.path
          io.rewind
          digest
        end
      end
    end
  end
end
