# frozen_string_literal: true

module Ingestion
  # Validazioni sincrone upload PDF (UC11.1): non vuoto, <= 10 MB, magic bytes %PDF- e MIME Marcel.
  class UploadValidator
    MAX_FILE_BYTES = 10 * 1024 * 1024
    PDF_MAGIC = '%PDF-'

    def call(file)
      return empty_error if file.blank? || !file.respond_to?(:read) || file.size.to_i <= 0
      return too_large_error if file.size.to_i > MAX_FILE_BYTES
      return unsupported_error unless valid_pdf?(file)

      nil
    end

    private

    def valid_pdf?(file)
      io = file.respond_to?(:tempfile) ? file.tempfile : file
      io.rewind
      header = io.read(5)
      io.rewind
      return false unless header == PDF_MAGIC

      detected = Marcel::MimeType.for(io, name: file.original_filename)
      io.rewind
      detected == 'application/pdf'
    end

    def empty_error
      { code: 'empty_or_unreadable', message: 'Il file PDF selezionato risulta vuoto o non leggibile.', status: 422 }
    end

    def too_large_error
      { code: 'file_too_large', message: 'Il file supera la dimensione massima consentita di 10 MB.', status: 413 }
    end

    def unsupported_error
      { code: 'unsupported_media_type', message: 'Formato file non valido: carica esclusivamente documenti PDF.',
        status: 415 }
    end
  end
end
