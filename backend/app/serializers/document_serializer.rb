# frozen_string_literal: true

# Serializza un record Document nel DTO ManagedDocumentDto atteso dal frontend Angular.
class DocumentSerializer
  def self.call(document)
    {
      id: document.id.to_s, title: document.title, bucket: document.bucket.slug,
      version: document.version, status: document.status, availability: document.availability,
      page_count: document.page_count, error_message: document.error_message,
      created_at: document.created_at.iso8601, ready_at: document.ready_at&.iso8601
    }
  end
end
