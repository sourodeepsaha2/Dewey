import { SemanticCache, cosineSimilarity } from './semanticCache';
import { closeRedis } from '../redis/client';

describe('SemanticCache (Cosine Similarity & Tenant Scoping)', () => {
  let cache: SemanticCache;
  const orgA = '11111111-1111-1111-1111-111111111111';
  const orgB = '22222222-2222-2222-2222-222222222222';

  beforeEach(async () => {
    cache = new SemanticCache();
    cache.clearMemory();
    await cache.clear(orgA).catch(() => {});
    await cache.clear(orgB).catch(() => {});
  });

  afterAll(async () => {
    await closeRedis().catch(() => {});
  });

  it('computes cosine similarity accurately', () => {
    const v1 = [1, 0, 0];
    const v2 = [1, 0, 0];
    const v3 = [0, 1, 0];
    const v4 = [0.7071, 0.7071, 0];

    expect(cosineSimilarity(v1, v2)).toBeCloseTo(1.0, 4);
    expect(cosineSimilarity(v1, v3)).toBeCloseTo(0.0, 4);
    expect(cosineSimilarity(v1, v4)).toBeCloseTo(0.7071, 3);
  });

  it('returns cached answer when query embedding exceeds similarity threshold', async () => {
    const baseEmbedding = [0.99, 0.05, 0.01];
    const similarQuery = [0.98, 0.06, 0.01]; // Highly similar (~0.999 cosine)

    await cache.set(orgA, 'What is Dewey?', baseEmbedding, 'Dewey is a RAG platform [1].', [
      { sourceNumber: 1, documentId: 'doc-1', documentTitle: 'Docs', page: 1, chunkId: 'c-1' },
    ]);

    const hit = await cache.findMatch(orgA, similarQuery, 0.95);
    expect(hit).not.toBeNull();
    expect(hit?.response).toBe('Dewey is a RAG platform [1].');
    expect(hit?.citations).toHaveLength(1);
    expect(hit?.score).toBeGreaterThanOrEqual(0.95);
  });

  it('returns null on cache miss when query similarity is below threshold', async () => {
    const baseEmbedding = [1.0, 0.0, 0.0];
    const differentQuery = [0.0, 1.0, 0.0]; // orthogonal (0.0 similarity)

    await cache.set(orgA, 'What is Dewey?', baseEmbedding, 'Dewey is a RAG platform [1].', []);

    const hit = await cache.findMatch(orgA, differentQuery, 0.92);
    expect(hit).toBeNull();
  });

  it('proves semantic cache NEVER crosses tenants', async () => {
    const embedding = [0.8, 0.6, 0.0];

    // Org A stores answer
    await cache.set(
      orgA,
      'Confidential Project X details',
      embedding,
      'Project X secret response [1]',
      [
        {
          sourceNumber: 1,
          documentId: 'doc-a',
          documentTitle: 'Secret A',
          page: 1,
          chunkId: 'ca-1',
        },
      ],
    );

    // Org B queries with the EXACT same embedding
    const hitOrgB = await cache.findMatch(orgB, embedding, 0.8);
    expect(hitOrgB).toBeNull(); // Org B must get cache MISS

    // Org A gets cache HIT
    const hitOrgA = await cache.findMatch(orgA, embedding, 0.8);
    expect(hitOrgA).not.toBeNull();
    expect(hitOrgA?.response).toBe('Project X secret response [1]');
  });
});
