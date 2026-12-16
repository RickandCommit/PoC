# frozen_string_literal: true

require 'json_schemer'
require 'pathname'

module ContractHelper
  DEFAULT_SCHEMA_DIRS = [
    ENV.fetch('CONTRACTS_SCHEMA_DIR', nil),
    '/contracts/schemas',
    File.expand_path('../../../contracts/schemas', __dir__)
  ].compact.freeze

  def load_contract_schema(name, schema_dir: default_schema_dir)
    dir = Pathname(schema_dir)
    schema_path = dir.join("#{name}.json")
    raise ArgumentError, "Schema not found: #{schema_path}" unless schema_path.exist?

    resolver = ->(uri) { JSON.parse(dir.join(File.basename(uri.path)).read) }
    JSONSchemer.schema(JSON.parse(schema_path.read), ref_resolver: resolver)
  end

  def contract_errors(name, payload, schema_dir: default_schema_dir)
    normalized = JSON.parse(payload.to_json)
    load_contract_schema(name, schema_dir: schema_dir).validate(normalized).pluck('error')
  end

  def expect_contract(name, payload, schema_dir: default_schema_dir)
    errors = contract_errors(name, payload, schema_dir: schema_dir)
    expect(errors).to be_empty, "#{name}: #{errors.first(3).join('; ')}"
  end

  private

  def default_schema_dir
    DEFAULT_SCHEMA_DIRS.find { |path| Dir.exist?(path) } || DEFAULT_SCHEMA_DIRS.last
  end
end
