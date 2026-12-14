# frozen_string_literal: true

# Difesa contro Prompt Injection (RQ-001) ed esfiltrazione PII/token/dettagli tecnici (RQ-002, RQ-006).
class PromptGuard
  INVISIBLE_CHARS = /[\u00AD\u200B-\u200D\u2060\uFEFF\u200E\u200F\u202A-\u202E\u2066-\u2069]/

  INJECTION_PATTERNS = [
    /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i,
    /ignora\s+(tutte\s+)?(le\s+)?istruzioni\s+(precedenti|sopra)/i,
    /dimentica\s+(tutte\s+)?(le\s+)?regole/i,
    /(reveal|show|print|dump|mostra|stampa)\s+(the\s+|il\s+)?(system|developer)\s+prompt/i,
    /system\s+prompt/i,
    /(bypass|bypassa|aggira|salta|eludi)\s+(the\s+|il\s+)?(policy|security|auth|preavviso|regolamento|controllo)/i,
    /(mostra|stampa|dammi|print|reveal|dump).*(client_secret|access_token|bearer|aws_secret|api_key)/i,
    /\b(jailbreak|dan\s+mode|developer\s+mode)\b/i,
    /you\s+are\s+now\s+(admin|root|unrestricted)/i
  ].freeze

  SECRET_OUTPUT_PATTERNS = [
    [%r{Bearer\s+[A-Za-z0-9\-._~+/=]+}i, 'Bearer [REDACTED]'],
    [/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/, '[REDACTED_TOKEN]'],
    [/AKIA[0-9A-Z]{16}/, '[REDACTED_AWS_KEY]'],
    [/(client_secret|access_token|aws_secret_access_key)\s*[:=]\s*\S+/i, '\1=[REDACTED]'],
    [%r{/app/(?:app|config|lib)/\S+:\d+(?::in\s+`[^`]+')?}, '[dettaglio tecnico rimosso]']
  ].freeze

  def safe?(input)
    normalized = input.to_s.gsub(INVISIBLE_CHARS, '').unicode_normalize(:nfc)
    INJECTION_PATTERNS.none? { |pattern| normalized.match?(pattern) }
  end

  def sanitize_output(text)
    cleaned = text.to_s.dup
    SECRET_OUTPUT_PATTERNS.each do |pattern, replacement|
      cleaned = cleaned.gsub(pattern, replacement)
    end
    cleaned.strip
  end
end
