# frozen_string_literal: true

require 'rails_helper'

RSpec.describe Ingestion::TextCleaner do
  let(:egg_footer) { 'EGGON - P.IVA: 04943770281 - WWW.EGGON.CO - OPENUP@EGGON.CO' }
  let(:footer_document) do
    [
      'Introduzione alle ferie.',
      egg_footer,
      'Pagina 1 di 3',
      'Articolo 2 sui permessi.',
      egg_footer,
      'Pagina 2 di 3',
      'Articolo 3 sul preavviso.',
      egg_footer,
      '3 / 3'
    ].join("\n")
  end
  let(:protected_markdown) do
    [
      '## Sezione ripetuta molto lunga',
      '| Colonna A | Colonna B molto lunga |',
      '- Voce elenco ripetuta molto lunga'
    ].cycle(3).to_a.join("\n")
  end

  it 'removes repeated Eggon-style footers and standalone page numbers' do
    cleaned = described_class.call(footer_document)

    expect(cleaned).not_to include('EGGON - P.IVA')
    expect(cleaned).not_to include('Pagina 1 di 3')
    expect(cleaned).not_to include('3 / 3')
    expect(cleaned).to include('Articolo 3 sul preavviso.')
  end

  it 'removes invisible characters, normalizes spaces, expands ligatures, and rejoins hyphenation' do
    raw = "Preavvi-\nso di\u200B 7\u00A0giorni per uf\ufb01ci e con\u00ADtrolli\u202E."

    cleaned = described_class.call(raw)

    expect(cleaned).to eq('Preavviso di 7 giorni per uffici e controlli.')
  end

  it 'preserves repeated markdown headings, table rows, and list items' do
    cleaned = described_class.call(protected_markdown)

    expect(cleaned.scan('## Sezione ripetuta molto lunga').size).to eq(3)
    expect(cleaned.scan('| Colonna A | Colonna B molto lunga |').size).to eq(3)
    expect(cleaned.scan('- Voce elenco ripetuta molto lunga').size).to eq(3)
  end
end
