import { RetrievalService } from './retrieval.service';
import { IRetrievalRepository } from './retrieval.repository';
import { MockEmbeddingProvider, ScoredChunk, Reranker } from '@dewey/shared';

// Mock withTenant for isolated unit tests
jest.mock('@dewey/shared', () => {
  const actual = jest.requireActual('@dewey/shared');
  return {
    ...actual,
    withTenant: jest.fn(async (_orgId: string, fn: (client: unknown) => Promise<unknown>) => {
      const mockClient = { query: jest.fn() };
      return fn(mockClient);
    }),
  };
});

describe('RetrievalService (Unit Tests)', () => {
  const orgId = '11111111-2222-3333-4444-555555555555';

  const mockChunks: ScoredChunk[] = [
    {
      id: 'chunk-1',
      documentId: 'doc-1',
      documentTitle: 'Architecture Guide',
      chunkIndex: 0,
      pageNumber: 1,
      content: 'Dewey uses PostgreSQL 16 with pgvector.',
      metadata: { department: 'engineering' },
      score: 0.032,
    },
    {
      id: 'chunk-2',
      documentId: 'doc-2',
      documentTitle: 'Operations Manual',
      chunkIndex: 1,
      pageNumber: 4,
      content: 'Redis cluster handles BullMQ and sessions.',
      metadata: { department: 'ops' },
      score: 0.028,
    },
  ];

  it('generates embedding and executes hybrid search with configurable topK and rrfK', async () => {
    const mockRepo: IRetrievalRepository = {
      hybridSearch: jest.fn().mockResolvedValue(mockChunks),
    };
    const embeddingProvider = new MockEmbeddingProvider();
    const service = new RetrievalService(mockRepo, embeddingProvider);

    const result = await service.search(orgId, {
      queryText: 'How is vector search implemented?',
      topK: 5,
      rrfK: 50,
      filter: { department: 'engineering' },
    });

    expect(result).toHaveLength(2);
    expect(mockRepo.hybridSearch).toHaveBeenCalledTimes(1);

    const callArgs = (mockRepo.hybridSearch as jest.Mock).mock.calls[0][1];
    expect(callArgs.queryText).toBe('How is vector search implemented?');
    expect(callArgs.topK).toBe(5);
    expect(callArgs.rrfK).toBe(50);
    expect(callArgs.filter).toEqual({ department: 'engineering' });
    expect(callArgs.embedding).toHaveLength(1536);
  });

  it('applies custom reranker when specified', async () => {
    const mockRepo: IRetrievalRepository = {
      hybridSearch: jest.fn().mockResolvedValue(mockChunks),
    };
    const mockReranker: Reranker = {
      name: 'test-reranker',
      rerank: jest.fn().mockResolvedValue([mockChunks[1], mockChunks[0]]),
    };

    const service = new RetrievalService(mockRepo, new MockEmbeddingProvider(), mockReranker);

    const result = await service.search(orgId, {
      queryText: 'Operations',
      topK: 2,
    });

    expect(mockReranker.rerank).toHaveBeenCalledWith('Operations', mockChunks, 2);
    expect(result[0]?.id).toBe('chunk-2');
  });
});
