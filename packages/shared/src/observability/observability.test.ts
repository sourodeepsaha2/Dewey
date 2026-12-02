import {
  initTracer,
  getTracer,
  withSpan,
  traceRetrieval,
  traceRerank,
  traceLLMCall,
  traceEmbedding,
  traceQueueJob,
  getInMemorySpans,
  clearInMemorySpans,
} from './tracer';
import { getMetricsService } from './metrics';
import {
  captureExceptionWithTenant,
  sanitizeSentryContext,
  getTestSentryEvents,
  clearTestSentryEvents,
  initSentry,
} from './sentry';

describe('Observability Module', () => {
  beforeEach(() => {
    clearInMemorySpans();
    clearTestSentryEvents();
    getMetricsService().resetMetrics();
  });

  describe('OpenTelemetry Tracing', () => {
    it('creates active spans with correct status and attributes', async () => {
      initTracer({ serviceName: 'dewey-test' });
      expect(getTracer()).toBeDefined();

      const result = await withSpan(
        'test.operation',
        { 'tenant.id': 'org_123', count: 42 },
        async span => {
          span.setAttribute('custom.attr', 'value');
          return 'success';
        },
      );

      expect(result).toBe('success');
      const spans = getInMemorySpans();
      expect(spans.length).toBeGreaterThan(0);
      const span = spans.find(s => s.name === 'test.operation');
      expect(span).toBeDefined();
      expect(span?.attributes['tenant.id']).toBe('org_123');
      expect(span?.attributes['count']).toBe(42);
      expect(span?.attributes['custom.attr']).toBe('value');
    });

    it('records error status and exceptions on failure', async () => {
      await expect(
        withSpan('failing.operation', { 'tenant.id': 'org_123' }, async () => {
          throw new Error('Operation failed unexpectedly');
        }),
      ).rejects.toThrow('Operation failed unexpectedly');

      const spans = getInMemorySpans();
      const span = spans.find(s => s.name === 'failing.operation');
      expect(span).toBeDefined();
      expect(span?.status.code).toBe(2); // SpanStatusCode.ERROR
      expect(span?.status.message).toBe('Operation failed unexpectedly');
    });

    it('generates required retrieval, rerank, LLM call, and embedding spans', async () => {
      // 1. Retrieval span
      await traceRetrieval(
        {
          orgId: 'org_rag_1',
          query: 'What is hybrid search?',
          topK: 10,
          rrfK: 60,
          filters: { category: 'tech' },
        },
        async span => {
          span.setAttribute('rag.retrieved_count', 5);
          return [1, 2, 3];
        },
      );

      // 2. Rerank span
      await traceRerank({ candidateCount: 5, model: 'cross-encoder' }, async span => {
        span.setAttribute('rag.final_count', 3);
        return [1, 2];
      });

      // 3. LLM call span
      await traceLLMCall(
        { provider: 'openai', model: 'gpt-4o', streaming: true, orgId: 'org_rag_1' },
        async span => {
          span.setAttribute('llm.tokens', 150);
          return 'hello world';
        },
      );

      // 4. Embedding span
      await traceEmbedding(
        { provider: 'openai', model: 'text-embedding-3-small', batchSize: 8, orgId: 'org_rag_1' },
        async () => [[0.1, 0.2]],
      );

      // 5. Queue job span
      await traceQueueJob(
        {
          queue: 'document-ingestion',
          jobId: 'job_456',
          stage: 'parse',
          orgId: 'org_rag_1',
          documentId: 'doc_789',
        },
        async () => 'done',
      );

      const spanNames = getInMemorySpans().map(s => s.name);
      expect(spanNames).toContain('retrieval');
      expect(spanNames).toContain('rerank');
      expect(spanNames).toContain('llm_call');
      expect(spanNames).toContain('embedding');
      expect(spanNames).toContain('queue.job');
    });
  });

  describe('Prometheus Metrics', () => {
    it('records and formats all required Prometheus metrics', async () => {
      const metrics = getMetricsService();

      // Record test samples for all required metric categories
      metrics.recordHttpRequest('POST', '/v1/chat', 200, 0.25);
      metrics.recordHttpRequest('GET', '/v1/documents', 500, 0.1);
      metrics.recordQueueDepth('document-ingestion', 'waiting', 12);
      metrics.recordQueueDepth('document-ingestion', 'active', 3);
      metrics.recordJobDuration('parse', 'success', 0.45);
      metrics.recordJobDuration('chunk', 'success', 0.12);
      metrics.recordLlmCall('openai', 'gpt-4o', 1.25, false);
      metrics.recordLlmCall('openai', 'gpt-4o', 0.8, true, 'RateLimitError');
      metrics.recordTokensUsed('prompt', 'gpt-4o', 'org_123', 500);
      metrics.recordTokensUsed('completion', 'gpt-4o', 'org_123', 150);
      metrics.recordCacheAccess(true, 'org_123');
      metrics.recordCacheAccess(false, 'org_123');
      metrics.recordRateLimitRejection('free', 'org_123');
      metrics.recordRetrieval('hybrid_rrf', 0.08);
      metrics.recordEmbedding('openai', 'text-embedding-3-small', 0.15);

      const output = await metrics.getMetrics();
      expect(metrics.getContentType()).toBeDefined();

      // Verify each required metric is present in the exposition format
      expect(output).toContain('dewey_http_request_duration_seconds');
      expect(output).toContain('dewey_queue_depth');
      expect(output).toContain('dewey_job_duration_seconds');
      expect(output).toContain('dewey_llm_request_duration_seconds');
      expect(output).toContain('dewey_llm_errors_total');
      expect(output).toContain('dewey_tokens_total');
      expect(output).toContain('dewey_cache_hits_total');
      expect(output).toContain('dewey_cache_requests_total');
      expect(output).toContain('dewey_rate_limit_rejections_total');
      expect(output).toContain('dewey_retrieval_duration_seconds');
      expect(output).toContain('dewey_embedding_duration_seconds');
    });
  });

  describe('Sentry Error Reporting & Tenant Tagging', () => {
    it('tags tenant id and never includes document contents or secrets', () => {
      initSentry();

      captureExceptionWithTenant(new Error('Vector search database timeout'), {
        orgId: 'tenant_org_abc',
        userId: 'usr_xyz',
        reqId: 'req_123',
        extra: {
          chunkIndex: 3,
          documentTitle: 'Annual Report',
          // Malicious / sensitive fields that MUST be redacted
          content: 'Secret confidential corporate information',
          apiKey: 'rag_live_1234567890abcdef',
          password: 'SuperSecretPassword!',
        },
      });

      const events = getTestSentryEvents();
      expect(events.length).toBe(1);
      const event = events[0]!;

      // 1. Verify tenant ID is tagged
      expect(event.tags['tenant_id']).toBe('tenant_org_abc');
      expect(event.tags['org_id']).toBe('tenant_org_abc');
      expect(event.tags['request_id']).toBe('req_123');

      // 2. Verify sensitive document content and secrets are sanitized
      expect(event.extra['content']).toBe('[REDACTED_SENSITIVE]');
      expect(event.extra['apiKey']).toBe('[REDACTED_SENSITIVE]');
      expect(event.extra['password']).toBe('[REDACTED_SENSITIVE]');
      expect(event.extra['chunkIndex']).toBe(3);
    });

    it('sanitizes nested objects containing forbidden keys', () => {
      const nested = {
        meta: {
          text: 'This should be redacted',
          nestedSecret: {
            token: 'bearer_token_123',
            safeValue: 42,
          },
        },
      };

      const cleaned = sanitizeSentryContext(nested);
      expect((cleaned['meta'] as Record<string, unknown>)['text']).toBe('[REDACTED_SENSITIVE]');
      const secretObj = (cleaned['meta'] as Record<string, unknown>)['nestedSecret'] as Record<
        string,
        unknown
      >;
      expect(secretObj['token']).toBe('[REDACTED_SENSITIVE]');
      expect(secretObj['safeValue']).toBe(42);
    });
  });
});
