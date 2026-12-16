# frozen_string_literal: true

[
  {
    slug: 'company_policy',
    name: 'Regolamenti aziendali',
    kind: 'company_policy',
    description: 'Regolamenti e procedure HR aziendali (es. ferie, permessi, malattia).'
  },
  {
    slug: 'product_manual',
    name: 'Manuali NEXUM',
    kind: 'product_manual',
    description: "Manuali e istruzioni d'uso della piattaforma NEXUM."
  }
].each do |attrs|
  Bucket.find_or_create_by!(slug: attrs[:slug]) do |bucket|
    bucket.name = attrs[:name]
    bucket.kind = attrs[:kind]
    bucket.description = attrs[:description]
  end
end
