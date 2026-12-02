import { NoopReranker } from './noopReranker';
import { CrossEncoderReranker } from './crossEncoderReranker';
import { LLMReranker } from './llmReranker';
import { getReranker } from './factory';
import { ScoredChunk } from './types';
import { MockLLMProvider } from '../llm/mockProvider';

describe('Rerankers', () => {
  const chunks: ScoredChunk[] = [
    {
      id: 'chunk-1',
      documentId: 'doc-1',
      documentTitle: 'Doc A',
      chunkIndex: 0,
      pageNumber: 1,
      content: 'Dewey is a production-grade multi-tenant RAG platform.',
      metadata: {},
      score: 0.4,
    },
    {
      id: 'chunk-2',
      documentId: 'doc-2',
      documentTitle: 'Doc B',
      chunkIndex: 1,
      pageNumber: 2,
      content: 'PostgreSQL 16 with pgvector handles vector embeddings.',
      metadata: {},
      score: 0.6,
    },
    {
      id: 'chunk-3',
      documentId: 'doc-3',
      documentTitle: 'Doc C',
      chunkIndex: 2,
      pageNumber: 3,
      content: 'A completely unrelated text about cooking apples.',
      metadata: {},
      score: 0.1,
    },
  ];

  it('NoopReranker preserves score ordering and respects topK', async () => {
    const reranker = new NoopReranker();
    const result = await reranker.rerank('query', chunks, 2);
    expect(result).toHaveLength(2);
    expect(result[0]?.id).toBe('chunk-2');
    expect(result[1]?.id).toBe('chunk-1');
  });

  it('CrossEncoderReranker boosts chunks matching query keywords and phrase', async () => {
    const reranker = new CrossEncoderReranker();
    const result = await reranker.rerank('Dewey platform', chunks, 3);
    expect(result).toHaveLength(3);
    // chunk-1 has both 'dewey' and 'platform' and should be promoted to top
    expect(result[0]?.id).toBe('chunk-1');
  });

  it('LLMReranker parses LLM score array and reranks', async () => {
    const mockLLM = new MockLLMProvider({
      responseWords: ['[3, 9, 1]'],
    });
    const reranker = new LLMReranker(mockLLM);
    const result = await reranker.rerank('vector search', chunks, 2);
    expect(result).toHaveLength(2);
    expect(result[0]?.id).toBe('chunk-2'); // score 9 / 10 = 0.9
  });

  it('factory returns requested reranker instance', () => {
    expect(getReranker('noop')).toBeInstanceOf(NoopReranker);
    expect(getReranker('cross-encoder')).toBeInstanceOf(CrossEncoderReranker);
    expect(getReranker('llm')).toBeInstanceOf(LLMReranker);
  });
});
