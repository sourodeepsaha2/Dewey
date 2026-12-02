import { ChatService, ChatStreamEvent } from './chat.service';
import { RetrievalService } from '../retrieval/retrieval.service';
import {
  MockLLMProvider,
  RedisSessionStore,
  ScoredChunk,
  LLMProvider,
  LLMStreamRequest,
  EmbeddingProvider,
  SemanticCache,
  UsageService,
} from '@dewey/shared';

describe('ChatService (Unit Tests)', () => {
  const orgId = '11111111-2222-3333-4444-555555555555';

  const mockUsageService = {
    checkMonthlyQuota: jest.fn().mockResolvedValue({ usedTokens: 0, quota: 100000 }),
    recordUsage: jest.fn().mockResolvedValue(undefined),
    getUsageSummary: jest.fn(),
  } as unknown as UsageService;

  const mockSemanticCache = {
    findMatch: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
  } as unknown as SemanticCache;

  const mockEmbeddingProvider: EmbeddingProvider = {
    name: 'mock',
    dimension: 1536,
    embedBatch: jest.fn().mockResolvedValue([new Array(1536).fill(0.01)]),
  };

  const mockRetrievedChunks: ScoredChunk[] = [
    {
      id: 'chunk-101',
      documentId: 'doc-001',
      documentTitle: 'Dewey Platform Overview',
      chunkIndex: 0,
      pageNumber: 3,
      content: 'Dewey enforces multi-tenancy using PostgreSQL Row Level Security (RLS).',
      metadata: {},
      score: 0.033,
    },
    {
      id: 'chunk-102',
      documentId: 'doc-002',
      documentTitle: 'Security Manual',
      chunkIndex: 1,
      pageNumber: 5,
      content: 'The rag_app role connects without table ownership.',
      metadata: {},
      score: 0.031,
    },
  ];

  it('streams tokens and delivers final citations event with document title, page, and chunkId', async () => {
    const mockRetrieval = {
      search: jest.fn().mockResolvedValue(mockRetrievedChunks),
    } as unknown as RetrievalService;

    const mockLLM = new MockLLMProvider({
      responseWords: ['Dewey', ' uses', ' RLS', ' [1].'],
    });

    const sessionStore = new RedisSessionStore();
    sessionStore.clearMemory();

    const service = new ChatService(
      mockRetrieval,
      mockLLM,
      sessionStore,
      mockEmbeddingProvider,
      mockSemanticCache,
      mockUsageService,
    );

    const events: ChatStreamEvent[] = [];
    const stream = service.executeChat(orgId, {
      message: 'How is multi-tenancy enforced?',
      topK: 5,
    });

    for await (const event of stream) {
      events.push(event);
    }

    // Verify token stream events
    const tokenEvents = events.filter(e => e.event === 'token');
    expect(tokenEvents.length).toBe(4);
    const textOutput = tokenEvents.map(e => (e.data as { token: string }).token).join('');
    expect(textOutput).toBe('Dewey uses RLS [1].');

    // Verify final citation event
    const citationEvent = events.find(e => e.event === 'citation');
    expect(citationEvent).toBeDefined();

    const citationData = citationEvent!.data as {
      sessionId: string;
      citations: Array<{
        sourceNumber: number;
        documentTitle: string;
        page: number | null;
        chunkId: string;
      }>;
    };

    expect(citationData.citations).toHaveLength(2);
    expect(citationData.citations[0]).toEqual({
      sourceNumber: 1,
      documentId: 'doc-001',
      documentTitle: 'Dewey Platform Overview',
      page: 3,
      chunkId: 'chunk-101',
    });
    expect(citationData.citations[1]).toEqual({
      sourceNumber: 2,
      documentId: 'doc-002',
      documentTitle: 'Security Manual',
      page: 5,
      chunkId: 'chunk-102',
    });

    // Verify done event
    const doneEvent = events.find(e => e.event === 'done');
    expect(doneEvent).toBeDefined();

    // Verify session was persisted
    const sessionMessages = await sessionStore.getSession(orgId, citationData.sessionId);
    expect(sessionMessages).toHaveLength(2);
    expect(sessionMessages[0]?.role).toBe('user');
    expect(sessionMessages[0]?.content).toBe('How is multi-tenancy enforced?');
    expect(sessionMessages[1]?.role).toBe('assistant');
    expect(sessionMessages[1]?.content).toBe('Dewey uses RLS [1].');
  });

  it('prompts model to answer only from context and declare when context is insufficient', async () => {
    let capturedPrompt = '';
    const customLLM: LLMProvider = {
      name: 'spy-llm',
      generateStream: async function* (req: LLMStreamRequest) {
        capturedPrompt = JSON.stringify(req.messages);
        yield {
          text: 'I do not have enough information in the provided context to answer this question.',
        };
      },
    };

    const mockRetrieval = {
      search: jest.fn().mockResolvedValue([]), // No relevant chunks
    } as unknown as RetrievalService;

    const sessionStore = new RedisSessionStore();
    sessionStore.clearMemory();

    const service = new ChatService(
      mockRetrieval,
      customLLM,
      sessionStore,
      mockEmbeddingProvider,
      mockSemanticCache,
      mockUsageService,
    );

    const events: ChatStreamEvent[] = [];
    for await (const event of service.executeChat(orgId, {
      message: 'What is quantum teleportation?',
    })) {
      events.push(event);
    }

    // Verify prompt instructions
    expect(capturedPrompt).toContain(
      "Answer the user's question using ONLY the provided context sources below",
    );
    expect(capturedPrompt).toContain(
      'I do not have enough information in the provided context to answer this question',
    );
    expect(capturedPrompt).toContain('No relevant documents found');

    const tokenEvents = events.filter(e => e.event === 'token');
    const responseText = tokenEvents.map(e => (e.data as { token: string }).token).join('');
    expect(responseText).toContain('I do not have enough information');
  });
});
