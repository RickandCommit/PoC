# frozen_string_literal: true

require 'aws-sdk-bedrockruntime'
require 'zlib'

module Bedrock
  # Client embedding AWS Bedrock (eu.cohere.embed-v4:0, 1024 dim) con mock deterministico L2-normalizzato.
  class EmbeddingClient
    DIMENSIONS = 1024
    BATCH_SIZE = 96

    def initialize(model_id:, region:, mock_mode:)
      @model_id = model_id
      @region = region
      @mock_mode = mock_mode
    end

    def embed_documents(texts)
      list = Array(texts)
      return [] if list.empty?
      return list.map { |text| deterministic_vector(text) } if @mock_mode

      embed_remote(list, 'search_document')
    end

    def embed_query(text)
      return deterministic_vector(text.to_s) if @mock_mode

      embed_remote([text.to_s], 'search_query').first
    end

    private

    def embed_remote(texts, input_type)
      client = Aws::BedrockRuntime::Client.new(region: @region)
      texts.each_slice(BATCH_SIZE).flat_map { |slice| invoke_slice(client, slice, input_type) }
    rescue Aws::BedrockRuntime::Errors::ThrottlingException => e
      raise RubyLlmBedrockAdapter::ThrottledError, e.message
    rescue Aws::Errors::ServiceError => e
      raise RubyLlmBedrockAdapter::UnavailableError, "Bedrock embedding error: #{e.class}"
    end

    def invoke_slice(client, slice, input_type)
      body = {
        texts: slice, input_type: input_type, embedding_types: ['float'],
        output_dimension: DIMENSIONS, truncate: 'NONE'
      }.to_json
      resp = client.invoke_model(model_id: @model_id, content_type: 'application/json', accept: '*/*', body: body)
      extract_vectors(JSON.parse(resp.body.read))
    end

    def extract_vectors(parsed)
      raw = parsed.fetch('embeddings')
      vectors = raw.is_a?(Hash) ? raw.fetch('float') : raw
      vectors.each { |vec| raise "unexpected dimension #{vec.size}" unless vec.size == DIMENSIONS }
      vectors
    end

    def deterministic_vector(text)
      vec = Array.new(DIMENSIONS, 0.0)
      text.to_s.downcase.scan(/[[:alnum:]]{2,}/).each { |tok| vec[Zlib.crc32(tok) % DIMENSIONS] += 1.0 }
      l2_normalize(vec)
    end

    def l2_normalize(vec)
      norm = Math.sqrt(vec.sum { |v| v * v })
      if norm.zero?
        vec[0] = 1.0
        return vec
      end
      vec.map { |v| v / norm }
    end
  end
end
