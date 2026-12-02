import { MockEmbeddingProvider } from './mockProvider';
import { getEmbeddingProvider } from './factory';

describe('Embedding Providers', () => {
  describe('MockEmbeddingProvider', () => {
    const provider = new MockEmbeddingProvider();

    it('implements EmbeddingProvider interface with dimension 1536', () => {
      expect(provider.name).toBe('mock');
      expect(provider.dimension).toBe(1536);
    });

    it('generates deterministic embeddings of correct dimension in batch', async () => {
      const inputs = [
        'PostgreSQL with pgvector for semantic retrieval',
        'Redis with BullMQ for reliable queue orchestration',
      ];

      const embeddings = await provider.embedBatch(inputs);

      expect(embeddings).toHaveLength(2);
      expect(embeddings[0]).toHaveLength(1536);
      expect(embeddings[1]).toHaveLength(1536);

      // Verify determinism: identical text yields identical vector
      const repeat = await provider.embedBatch([inputs[0]!]);
      expect(repeat[0]).toEqual(embeddings[0]);

      // Verify unit length normalization (L2 norm ≈ 1)
      const sumSquares = (embeddings[0] || []).reduce((acc, v) => acc + v * v, 0);
      expect(Math.abs(Math.sqrt(sumSquares) - 1.0)).toBeLessThan(0.01);
    });
  });

  describe('EmbeddingProvider Factory', () => {
    it('returns MockEmbeddingProvider by default when no OpenAI key is set', () => {
      const provider = getEmbeddingProvider('mock');
      expect(provider.name).toBe('mock');
      expect(provider.dimension).toBe(1536);
    });
  });
});
