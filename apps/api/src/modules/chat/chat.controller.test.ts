import http from 'http';
import request from 'supertest';
import express, { Request, Response, NextFunction } from 'express';
import { ChatController } from './chat.controller';
import { ChatService } from './chat.service';
import { RetrievalService } from '../retrieval/retrieval.service';
import {
  MockLLMProvider,
  RedisSessionStore,
  LLMProvider,
  LLMStreamRequest,
  closeRedis,
  EmbeddingProvider,
  SemanticCache,
  UsageService,
} from '@dewey/shared';

describe('ChatController (SSE Streaming & Client Disconnect)', () => {
  const orgId = '11111111-2222-3333-4444-555555555555';

  afterAll(async () => {
    await closeRedis().catch(() => {});
  });

  function buildTestApp(customLLM?: LLMProvider) {
    const app = express();
    app.use(express.json());

    // Inject tenant context mock
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.tenant = { orgId, role: 'member', authType: 'jwt' };
      req.id = 'test-request-id';
      next();
    });

    const mockRetrieval = {
      search: jest.fn().mockResolvedValue([
        {
          id: 'chunk-1',
          documentId: 'doc-1',
          documentTitle: 'Test Doc',
          chunkIndex: 0,
          pageNumber: 1,
          content: 'Verified fact content',
          metadata: {},
          score: 0.05,
        },
      ]),
    } as unknown as RetrievalService;

    const llm =
      customLLM ??
      new MockLLMProvider({
        responseWords: ['Hello', ' world', ' [1]'],
        delayMs: 5,
      });

    const sessionStore = new RedisSessionStore();
    sessionStore.clearMemory();

    const mockUsageService = {
      checkMonthlyQuota: jest.fn().mockResolvedValue({ usedTokens: 0, quota: 100000 }),
      recordUsage: jest.fn().mockResolvedValue(undefined),
      getUsageSummary: jest.fn(),
    };

    const mockSemanticCache = {
      findMatch: jest.fn().mockResolvedValue(null),
      set: jest.fn().mockResolvedValue(undefined),
    };

    const mockEmbeddingProvider = {
      name: 'mock',
      dimension: 1536,
      embedBatch: jest.fn().mockResolvedValue([new Array(1536).fill(0.01)]),
    };

    const service = new ChatService(
      mockRetrieval,
      llm,
      sessionStore,
      mockEmbeddingProvider as unknown as EmbeddingProvider,
      mockSemanticCache as unknown as SemanticCache,
      mockUsageService as unknown as UsageService,
    );
    const controller = new ChatController(service);

    app.post('/v1/chat', controller.streamChat);
    return app;
  }

  it('streams SSE response with Content-Type text/event-stream and properly formatted events', async () => {
    const app = buildTestApp();

    const res = await request(app).post('/v1/chat').send({ message: 'What is Dewey?' }).expect(200);

    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.headers['cache-control']).toContain('no-cache');

    const bodyText = res.text;
    expect(bodyText).toContain('event: token');
    expect(bodyText).toContain('data: {"token":"Hello"}');
    expect(bodyText).toContain('event: citation');
    expect(bodyText).toContain('"documentTitle":"Test Doc"');
    expect(bodyText).toContain('event: done');
    expect(bodyText).toContain('data: [DONE]');
  });

  it('cancels upstream LLM call when client aborts/disconnects', async () => {
    let streamAborted = false;

    const slowLLM: LLMProvider = {
      name: 'slow-llm',
      generateStream: async function* (req: LLMStreamRequest) {
        if (req.signal) {
          if (req.signal.aborted) {
            streamAborted = true;
          }
          req.signal.addEventListener('abort', () => {
            streamAborted = true;
          });
        }
        for (let i = 0; i < 50; i++) {
          if (req.signal?.aborted) {
            streamAborted = true;
            const err = new Error('Request aborted');
            err.name = 'AbortError';
            throw err;
          }
          await new Promise(r => setTimeout(r, 20));
          yield { text: `token-${i} ` };
        }
      },
    };

    const app = buildTestApp(slowLLM);
    const server = http.createServer(app);

    await new Promise<void>(resolve => {
      server.listen(0, () => resolve());
    });

    const port = (server.address() as { port: number }).port;

    await new Promise<void>((resolve) => {
      const clientReq = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/v1/chat',
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
        },
        res => {
          res.on('data', () => {
            // As soon as the first stream chunk arrives, client abruptly disconnects
            clientReq.destroy();
          });
        },
      );

      clientReq.on('close', () => {
        resolve();
      });

      clientReq.on('error', () => {
        resolve();
      });

      clientReq.write(JSON.stringify({ message: 'Stream will be canceled' }));
      clientReq.end();
    });

    // Allow brief event loop cycle for abort propagation and close server
    await new Promise(r => setTimeout(r, 60));
    await new Promise<void>(resolve => server.close(() => resolve()));

    expect(streamAborted).toBe(true);
  });
});
