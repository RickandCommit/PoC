# frozen_string_literal: true

module Ingestion
  # Chunking strutturale per sezioni/intestazioni (supporta anche PDF continui a pagina unica).
  class Chunker
    MAX_CHARS = 1800
    OVERLAP_CHARS = 150
    ATX_HEADING = /\A(\#{1,4})\s+(.+?)\s*\z/
    BOLD_HEADING = /\A\*\*([^*]{3,90})\*\*\s*\z/
    PAGE_MARKER = /\A<!--\s*page:\s*(\d+)\s*-->\s*\z/i

    def self.call(markdown)
      new.call(markdown)
    end

    def call(markdown)
      text = markdown.to_s.strip
      return [] if text.empty?

      build_chunks(extract_sections(text))
    end

    private

    def extract_sections(text)
      sections = []
      state = { path: ['Documento'], page: 1, start_page: 1, lines: [] }
      text.each_line { |raw| process_line(raw.chomp, sections, state) }
      flush_section(sections, state)
      sections
    end

    def process_line(line, sections, state)
      if (m = line.match(PAGE_MARKER))
        state[:page] = m[1].to_i
        return
      end
      advance_heading(line, sections, state)
      state[:lines] << line
    end

    def advance_heading(line, sections, state)
      heading = detect_heading(line)
      return unless heading

      flush_section(sections, state)
      state[:path] = state[:path].take([heading[:level] - 1, 0].max) + [heading[:title]]
      state[:start_page] = state[:page]
    end

    def detect_heading(line)
      if (m = line.match(ATX_HEADING))
        { level: m[1].length, title: m[2].strip }
      elsif (m = line.match(BOLD_HEADING))
        { level: 2, title: m[1].strip }
      end
    end

    def flush_section(sections, state)
      content = state[:lines].join("\n").strip
      state[:lines] = []
      return if content.empty?

      sections << { content: content, section_path: state[:path].dup,
                    page_start: state[:start_page], page_end: state[:page] }
    end

    def build_chunks(sections)
      ordinal = 0
      sections.flat_map do |sec|
        split_oversized(sec[:content]).map do |piece|
          chunk = { ordinal: ordinal, content: piece, section_path: sec[:section_path],
                    page_start: sec[:page_start], page_end: sec[:page_end],
                    token_count: piece.split.size, metadata: { section: sec[:section_path].last } }
          ordinal += 1
          chunk
        end
      end
    end

    def split_oversized(content)
      return [content] if content.length <= MAX_CHARS

      blocks = content.split(/\n{2,}/).flat_map do |para|
        para.length > MAX_CHARS && !para.lstrip.start_with?('|') ? slice_long_text(para) : [para]
      end
      pack_blocks(blocks)
    end

    def pack_blocks(blocks)
      chunks = []
      current = +''
      blocks.each { |block| current = append_block(chunks, current, block) }
      chunks << current unless current.empty?
      chunks
    end

    def append_block(chunks, current, block)
      candidate = current.empty? ? block : "#{current}\n\n#{block}"
      return candidate if candidate.length <= MAX_CHARS || current.empty?

      chunks << current
      "#{overlap_tail(current)}\n\n#{block}".strip
    end

    def overlap_tail(text)
      return '' if text.lstrip.start_with?('|')

      text.length > OVERLAP_CHARS ? text[-OVERLAP_CHARS..].lstrip : ''
    end

    def slice_long_text(text)
      text.scan(/.{1,#{MAX_CHARS}}(?:\s+|\z)/m).map(&:strip).reject(&:empty?)
    end
  end
end
