# frozen_string_literal: true

class EnablePgExtensions < ActiveRecord::Migration[8.0]
  def change
    enable_extension 'vector' unless extension_enabled?('vector')
    enable_extension 'pgcrypto' unless extension_enabled?('pgcrypto')
  end
end
