import { Registry, Histogram, Gauge, Counter, collectDefaultMetrics } from 'prom-client';

export class MetricsService {
  public readonly registry: Registry;

  // 1. HTTP Request Latency
  public readonly httpRequestDuration: Histogram<string>;

  // 2. Queue Depth
  public readonly queueDepth: Gauge<string>;

  // 3. Ingestion Job Duration
  public readonly jobDuration: Histogram<string>;

  // 4. LLM Latency & Error Rate
  public readonly llmDuration: Histogram<string>;
  public readonly llmErrors: Counter<string>;
  public readonly llmRequests: Counter<string>;

  // 5. Tokens Used
  public readonly tokensUsed: Counter<string>;

  // 6. Semantic Cache
  public readonly cacheHits: Counter<string>;
  public readonly cacheRequests: Counter<string>;

  // 7. Rate-Limit Rejections
  public readonly rateLimitRejections: Counter<string>;

  // 8. Retrieval & Embedding Latency
  public readonly retrievalDuration: Histogram<string>;
  public readonly embeddingDuration: Histogram<string>;

  constructor() {
    this.registry = new Registry();

    // Default Node.js process metrics (memory, CPU, event loop lag, GC)
    collectDefaultMetrics({
      register: this.registry,
      prefix: 'dewey_process_',
    });

    this.httpRequestDuration = new Histogram({
      name: 'dewey_http_request_duration_seconds',
      help: 'HTTP request duration in seconds',
      labelNames: ['method', 'route', 'status_code'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
      registers: [this.registry],
    });

    this.queueDepth = new Gauge({
      name: 'dewey_queue_depth',
      help: 'Current depth of BullMQ queues by queue and state',
      labelNames: ['queue', 'state'],
      registers: [this.registry],
    });

    this.jobDuration = new Histogram({
      name: 'dewey_job_duration_seconds',
      help: 'Ingestion job duration in seconds by pipeline stage',
      labelNames: ['stage', 'status'],
      buckets: [0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
      registers: [this.registry],
    });

    this.llmDuration = new Histogram({
      name: 'dewey_llm_request_duration_seconds',
      help: 'LLM completion latency in seconds',
      labelNames: ['provider', 'model'],
      buckets: [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 30],
      registers: [this.registry],
    });

    this.llmErrors = new Counter({
      name: 'dewey_llm_errors_total',
      help: 'Total count of LLM call failures',
      labelNames: ['provider', 'model', 'error_type'],
      registers: [this.registry],
    });

    this.llmRequests = new Counter({
      name: 'dewey_llm_requests_total',
      help: 'Total count of LLM requests',
      labelNames: ['provider', 'model'],
      registers: [this.registry],
    });

    this.tokensUsed = new Counter({
      name: 'dewey_tokens_total',
      help: 'Total tokens consumed by LLM calls',
      labelNames: ['type', 'model', 'org_id'],
      registers: [this.registry],
    });

    this.cacheHits = new Counter({
      name: 'dewey_cache_hits_total',
      help: 'Total semantic cache hits',
      labelNames: ['org_id'],
      registers: [this.registry],
    });

    this.cacheRequests = new Counter({
      name: 'dewey_cache_requests_total',
      help: 'Total semantic cache lookups',
      labelNames: ['org_id'],
      registers: [this.registry],
    });

    this.rateLimitRejections = new Counter({
      name: 'dewey_rate_limit_rejections_total',
      help: 'Total number of rate-limit rejections (HTTP 429)',
      labelNames: ['plan', 'org_id'],
      registers: [this.registry],
    });

    this.retrievalDuration = new Histogram({
      name: 'dewey_retrieval_duration_seconds',
      help: 'Hybrid retrieval search duration in seconds',
      labelNames: ['strategy'],
      buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5],
      registers: [this.registry],
    });

    this.embeddingDuration = new Histogram({
      name: 'dewey_embedding_duration_seconds',
      help: 'Embedding generation duration in seconds',
      labelNames: ['provider', 'model'],
      buckets: [0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
      registers: [this.registry],
    });
  }

  public recordHttpRequest(
    method: string,
    route: string,
    statusCode: number,
    durationSeconds: number,
  ): void {
    const normalizedRoute = route.split('?')[0] || '/';
    this.httpRequestDuration.observe(
      {
        method: method.toUpperCase(),
        route: normalizedRoute,
        status_code: String(statusCode),
      },
      durationSeconds,
    );
  }

  public recordQueueDepth(queue: string, state: string, count: number): void {
    this.queueDepth.set({ queue, state }, count);
  }

  public recordJobDuration(stage: string, status: 'success' | 'failed', durationSeconds: number): void {
    this.jobDuration.observe({ stage, status }, durationSeconds);
  }

  public recordLlmCall(
    provider: string,
    model: string,
    durationSeconds: number,
    isError = false,
    errorType = 'none',
  ): void {
    this.llmRequests.inc({ provider, model }, 1);
    this.llmDuration.observe({ provider, model }, durationSeconds);
    if (isError) {
      this.llmErrors.inc({ provider, model, error_type: errorType }, 1);
    }
  }

  public recordTokensUsed(
    type: 'prompt' | 'completion',
    model: string,
    orgId: string,
    count: number,
  ): void {
    if (count > 0) {
      this.tokensUsed.inc({ type, model, org_id: orgId }, count);
    }
  }

  public recordCacheAccess(isHit: boolean, orgId: string): void {
    this.cacheRequests.inc({ org_id: orgId }, 1);
    if (isHit) {
      this.cacheHits.inc({ org_id: orgId }, 1);
    }
  }

  public recordRateLimitRejection(plan: string, orgId: string): void {
    this.rateLimitRejections.inc({ plan, org_id: orgId }, 1);
  }

  public recordRetrieval(strategy: string, durationSeconds: number): void {
    this.retrievalDuration.observe({ strategy }, durationSeconds);
  }

  public recordEmbedding(provider: string, model: string, durationSeconds: number): void {
    this.embeddingDuration.observe({ provider, model }, durationSeconds);
  }

  public async getMetrics(): Promise<string> {
    return this.registry.metrics();
  }

  public getContentType(): string {
    return this.registry.contentType;
  }

  public resetMetrics(): void {
    this.registry.resetMetrics();
  }
}

let metricsInstance: MetricsService | null = null;

export function getMetricsService(): MetricsService {
  if (!metricsInstance) {
    metricsInstance = new MetricsService();
  }
  return metricsInstance;
}
