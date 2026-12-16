# frozen_string_literal: true

# Serializza un record Message nei DTO CurrentSessionMessageDto e SendMessageResponseDto.
class ChatMessageSerializer
  def self.session_message(message)
    payload = (message.payload || {}).deep_symbolize_keys
    {
      message_id: message.id.to_s, role: message.role, kind: message.kind || 'info',
      reply: message.content, created_at: message.created_at.iso8601,
      citations: payload[:citations] || [], balances: payload[:balances],
      summary: payload[:summary], leave_preview: payload[:leave_preview]
    }
  end

  def self.reply_payload(message)
    session_message(message).except(:role).merge(session_id: message.chat_session_id)
  end
end
