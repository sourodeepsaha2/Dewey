import {
  trace,
  Tracer,
  Span,
  SpanStatusCode,
  AttributeValue,
} from '@opentelemetry/api';
import {
  BasicTracerProvider,
  InMemorySpanExporter,
  SimpleSpanProcessor,
  ReadableSpan,
} from '@opentelemetry/sdk-trace-base';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { getConfig } from '../config/env';

let activeTracer: Tracer | null = null;
let inMemoryExporter: InMemorySpanExporter | null = null;
let isInitialized = false;

export interface TracerInitOptions {
  serviceName?: string;
  enableInMemoryExporter?: boolean;
}

/**
 * Initialize OpenTelemetry TracerProvider
 */
export function initTracer(options: TracerInitOptions = {}): Tracer {
  if (isInitialized && activeTracer) {
    return activeTracer;
  }

  const config = getConfig();
  const serviceName = options.serviceName || config.OTEL_SERVICE_NAME || 'dewey';

  inMemoryExporter = new InMemorySpanExporter();
  const spanProcessors = [new SimpleSpanProcessor(inMemoryExporter)];

  const provider = new BasicTracerProvider({
    resource: resourceFromAttributes({
      'service.name': serviceName,
      'service.version': '0.1.0',
      'deployment.environment': config.NODE_ENV,
    }),
    spanProcessors,
  });

  trace.setGlobalTracerProvider(provider);
  activeTracer = trace.getTracer(serviceName, '0.1.0');
  isInitialized = true;

  return activeTracer;
}

/**
 * Retrieve the active Tracer instance
 */
export function getTracer(): Tracer {
  if (!activeTracer) {
    return initTracer();
  }
  return activeTracer;
}

/**
 * Retrieve in-memory captured spans (primarily used for unit/integration testing)
 */
export function getInMemorySpans(): ReadableSpan[] {
  return inMemoryExporter ? inMemoryExporter.getFinishedSpans() : [];
}

/**
 * Clear in-memory spans
 */
export function clearInMemorySpans(): void {
  if (inMemoryExporter) {
    inMemoryExporter.reset();
  }
}

function sanitizeAttributes(attrs?: Record<string, unknown>): Record<string, AttributeValue> {
  if (!attrs) return {};
  const sanitized: Record<string, AttributeValue> = {};
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
      sanitized[key] = value;
    } else if (Array.isArray(value) && value.every(v => typeof v === 'string')) {
      sanitized[key] = value as string[];
    } else {
      sanitized[key] = JSON.stringify(value);
    }
  }
  return sanitized;
}

/**
 * Execute an operation within an OpenTelemetry span
 */
export async function withSpan<T>(
  name: string,
  attributes: Record<string, unknown> | undefined,
  fn: (span: Span) => Promise<T> | T,
): Promise<T> {
  const tracer = getTracer();
  const sanitized = sanitizeAttributes(attributes);

  return tracer.startActiveSpan(name, { attributes: sanitized }, async (span: Span) => {
    try {
      const result = await fn(span);
      span.setStatus({ code: SpanStatusCode.OK });
      return result;
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      span.recordException(err);
      span.setStatus({
        code: SpanStatusCode.ERROR,
        message: err.message,
      });
      throw error;
    } finally {
      span.end();
    }
  });
}

/**
 * Retrieval span wrapper
 */
export async function traceRetrieval<T>(
  attributes: {
    orgId: string;
    query: string;
    topK?: number;
    rrfK?: number;
    filters?: Record<string, unknown>;
  },
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return withSpan(
    'retrieval',
    {
      'rag.operation': 'retrieval',
      'tenant.id': attributes.orgId,
      'rag.query_length': attributes.query.length,
      'rag.top_k': attributes.topK,
      'rag.rrf_k': attributes.rrfK,
      ...(attributes.filters ? { 'rag.filters': JSON.stringify(attributes.filters) } : {}),
    },
    fn,
  );
}

/**
 * Rerank span wrapper
 */
export async function traceRerank<T>(
  attributes: {
    candidateCount: number;
    model?: string;
  },
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return withSpan(
    'rerank',
    {
      'rag.operation': 'rerank',
      'rag.candidate_count': attributes.candidateCount,
      'rag.model': attributes.model || 'cross-encoder',
    },
    fn,
  );
}

/**
 * LLM Call span wrapper
 */
export async function traceLLMCall<T>(
  attributes: {
    provider: string;
    model: string;
    streaming?: boolean;
    orgId?: string;
  },
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return withSpan(
    'llm_call',
    {
      'rag.operation': 'llm_call',
      'llm.provider': attributes.provider,
      'llm.model': attributes.model,
      'llm.streaming': attributes.streaming ?? false,
      ...(attributes.orgId ? { 'tenant.id': attributes.orgId } : {}),
    },
    fn,
  );
}

/**
 * Embedding span wrapper
 */
export async function traceEmbedding<T>(
  attributes: {
    provider: string;
    model: string;
    batchSize: number;
    orgId?: string;
  },
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return withSpan(
    'embedding',
    {
      'rag.operation': 'embedding',
      'embedding.provider': attributes.provider,
      'embedding.model': attributes.model,
      'embedding.batch_size': attributes.batchSize,
      ...(attributes.orgId ? { 'tenant.id': attributes.orgId } : {}),
    },
    fn,
  );
}

/**
 * Queue Job span wrapper
 */
export async function traceQueueJob<T>(
  attributes: {
    queue: string;
    jobId?: string;
    stage: string;
    orgId: string;
    documentId?: string;
  },
  fn: (span: Span) => Promise<T>,
): Promise<T> {
  return withSpan(
    'queue.job',
    {
      'queue.name': attributes.queue,
      'queue.job_id': attributes.jobId || 'unknown',
      'queue.stage': attributes.stage,
      'tenant.id': attributes.orgId,
      'document.id': attributes.documentId || 'unknown',
    },
    fn,
  );
}
