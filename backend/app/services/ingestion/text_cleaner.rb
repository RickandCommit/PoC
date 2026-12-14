# frozen_string_literal: true

module Ingestion
  class TextCleaner
    INVISIBLE = /[\u00AD\u200B-\u200D\u2060\uFEFF\u200E\u200F\u202A-\u202E\u2066-\u2069]/
    SPACES    = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/
    CONTROL   = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/
    LIGATURES = { 'ﬀ' => 'ff', 'ﬁ' => 'fi', 'ﬂ' => 'fl', 'ﬃ' => 'ffi', 'ﬄ' => 'ffl' }.freeze
    PAGE_NUM  = %r{\A\s*(pagina\s+\d+(\s+di\s+\d+)?|\d+\s*/\s*\d+)\s*\z}i
    MIN_REPEATS = 3
    MIN_LENGTH  = 15

    def self.call(text)
      cleaned = normalize_characters(text.to_s)
      cleaned = strip_repeated_lines(cleaned)
      cleaned = cleaned.lines.grep_v(PAGE_NUM).join
      collapse_whitespace(cleaned)
    end

    def self.normalize_characters(text)
      text.unicode_normalize(:nfc)
          .gsub(INVISIBLE, '')
          .gsub(SPACES, ' ')
          .gsub(CONTROL, '')
          .gsub(/[\uFB00-\uFB04]/, LIGATURES)
          .gsub(/(\p{L})-\n(\p{Ll})/, '\1\2')
    end

    def self.strip_repeated_lines(text)
      counts = count_candidate_lines(text.lines)
      repeated = counts.select { |_, count| count >= MIN_REPEATS }.keys

      text.lines.reject do |line|
        !protected_line?(line) && repeated.include?(normalized_key(line))
      end.join
    end

    def self.count_candidate_lines(lines)
      lines.each_with_object(Hash.new(0)) do |line, counts|
        next if protected_line?(line) || line.strip.length < MIN_LENGTH

        counts[normalized_key(line)] += 1
      end
    end

    def self.protected_line?(line)
      line.lstrip.start_with?('#', '|', '-', '*')
    end

    def self.normalized_key(line)
      line.downcase.gsub(/\d+/, '#').gsub(/\s+/, ' ').strip
    end

    def self.collapse_whitespace(text)
      text.gsub(/[ \t]+/, ' ')
          .gsub(/ *\n */, "\n")
          .gsub(/\n{3,}/, "\n\n")
          .strip
    end

    private_class_method :normalize_characters,
                         :strip_repeated_lines,
                         :count_candidate_lines,
                         :protected_line?,
                         :normalized_key,
                         :collapse_whitespace
  end
end
