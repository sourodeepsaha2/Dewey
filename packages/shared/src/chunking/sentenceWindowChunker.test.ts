import { SentenceWindowChunker } from './sentenceWindowChunker';

describe('SentenceWindowChunker', () => {
  const chunker = new SentenceWindowChunker();

  it('groups sentences into token-bounded windows with trailing overlap', async () => {
    const text = [
      'Dewey enforces strict multi-tenant Row-Level Security in PostgreSQL.',
      'Every query runs inside a transaction with app.current_org configured.',
      'Hybrid retrieval fuses pgvector cosine similarity with tsvector full-text ranks.',
      'Reciprocal Rank Fusion balances semantic recall and exact keyword precision.',
      'Streaming chat emits inline citations grounded strictly in retrieved context.',
    ].join(' ');

    const chunks = await chunker.chunk([{ pageNumber: 1, text }], {
      targetTokens: 35,
      overlapPercentage: 0.3,
    });

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0]?.pageNumber).toBe(1);
    expect(chunks[0]?.metadata?.sentenceCount).toBeGreaterThan(0);

    // Adjacent chunks should share at least one overlapping sentence
    const firstText = chunks[0]?.content ?? '';
    const secondText = chunks[1]?.content ?? '';
    const firstSentences = firstText.split(/(?<=[.!?])\s+/);
    const lastSentenceOfFirst = firstSentences[firstSentences.length - 1] ?? '';
    expect(secondText).toContain(lastSentenceOfFirst);
  });

  it('returns empty array for blank pages', async () => {
    const chunks = await chunker.chunk([{ pageNumber: 1, text: '   \n\t  ' }]);
    expect(chunks).toEqual([]);
  });
});
