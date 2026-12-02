import { Queue, Job } from 'bullmq';
import { getRedisClient } from '../redis/client';
import { logger } from '../logging/logger';
import { getMetricsService } from '../observability/metrics';

export const DOCUMENT_INGESTION_QUEUE = 'document-ingestion';
export const DOCUMENT_INGESTION_DLQ = 'document-ingestion-dlq';

export interface IngestionJobPayload {
  jobId: string; // references ingestion_jobs.id
  documentId: string;
  orgId: string;
  storageKey: string;
  mimeType: string;
  title?: string;
  sourceUri?: string;
}

let ingestionQueue: Queue<IngestionJobPayload> | null = null;
let dlqQueue: Queue<IngestionJobPayload> | null = null;

export function getIngestionQueue(): Queue<IngestionJobPayload> {
  if (!ingestionQueue) {
    ingestionQueue = new Queue<IngestionJobPayload>(DOCUMENT_INGESTION_QUEUE, {
      connection: getRedisClient(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: 'exponential',
          delay: 1000,
        },
        removeOnComplete: {
          count: 1000,
        },
        removeOnFail: false,
      },
    });

    ingestionQueue.on('error', err => {
      logger.error({ err: err.message }, 'BullMQ Ingestion Queue error');
    });
  }
  return ingestionQueue;
}

export function getDlqQueue(): Queue<IngestionJobPayload> {
  if (!dlqQueue) {
    dlqQueue = new Queue<IngestionJobPayload>(DOCUMENT_INGESTION_DLQ, {
      connection: getRedisClient(),
      defaultJobOptions: {
        removeOnComplete: false,
        removeOnFail: false,
      },
    });
  }
  return dlqQueue;
}

export async function enqueueIngestionJob(
  payload: IngestionJobPayload,
): Promise<Job<IngestionJobPayload>> {
  const queue = getIngestionQueue();
  const job = await queue.add(`doc-${payload.documentId}`, payload, {
    jobId: payload.jobId,
  });
  logger.info(
    { jobId: job.id, documentId: payload.documentId, orgId: payload.orgId },
    'Enqueued document ingestion job',
  );
  await updateQueueDepthMetrics().catch(() => {});
  return job;
}

export async function updateQueueDepthMetrics(): Promise<void> {
  const queue = getIngestionQueue();
  try {
    const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
    const metrics = getMetricsService();
    metrics.recordQueueDepth(DOCUMENT_INGESTION_QUEUE, 'waiting', counts.waiting ?? 0);
    metrics.recordQueueDepth(DOCUMENT_INGESTION_QUEUE, 'active', counts.active ?? 0);
    metrics.recordQueueDepth(DOCUMENT_INGESTION_QUEUE, 'delayed', counts.delayed ?? 0);
    metrics.recordQueueDepth(DOCUMENT_INGESTION_QUEUE, 'failed', counts.failed ?? 0);
  } catch (err) {
    logger.warn({ err }, 'Failed to collect queue depth metrics');
  }
}

export async function closeQueues(): Promise<void> {
  if (ingestionQueue) {
    await ingestionQueue.close();
    ingestionQueue = null;
  }
  if (dlqQueue) {
    await dlqQueue.close();
    dlqQueue = null;
  }
}
