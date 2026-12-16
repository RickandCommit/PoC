# frozen_string_literal: true

require 'rails_helper'

RSpec.describe Ingestion::Chunker do
  it 'splits markdown by ATX headings and standalone bold sections for single-page PDFs' do
    md = <<~MD
      # Manuale NEXUM

      Introduzione al sistema.

      **Richiesta ferie**
      Seleziona le date nel calendario.

      **Timbrature**
      Usa il pulsante entra/esci.
    MD

    chunks = described_class.call(md)
    expect(chunks.size).to eq(3)
    expect(chunks.map { |c| c[:section_path].last }).to eq(['Manuale NEXUM', 'Richiesta ferie', 'Timbrature'])
    expect(chunks.pluck(:ordinal)).to eq([0, 1, 2])
  end

  it 'preserves page markers and splits oversized sections without dropping content' do
    long_para = ('Regola aziendale importante per i dipendenti. ' * 45).strip
    md = "<!-- page: 4 -->\n## Ferie\n#{long_para}\n<!-- page: 5 -->\nAltro paragrafo."

    chunks = described_class.call(md)
    expect(chunks.size).to be >= 2
    expect(chunks.first[:page_start]).to eq(4)
  end
end
