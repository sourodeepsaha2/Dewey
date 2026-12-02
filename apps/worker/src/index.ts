import { Worker } from 'bullmq';
import {
  loadConfig,
  logger,
  DOCUMENT_INGESTION_QUEUE,
  getRedisClient,
  IngestionJobPayload,
  initTracer,
  initSentry,
  getShutdownManager,
} from '@dewey/shared';
import { processIngestionJob } from './processor';

async function startWorker(): Promise<void> {
  const config = loadConfig();
  logger.info(
    { env: config.NODE_ENV, queue: DOCUMENT_INGESTION_QUEUE },
    'Starting Dewey BullMQ ingestion worker',
  );

  initTracer({ serviceName: 'dewey-worker' });
  initSentry();

  const redisConnection = getRedisClient();

  const worker = new Worker<IngestionJobPayload>(
    DOCUMENT_INGESTION_QUEUE,
    async job => {
      await processIngestionJob(job);
    },
    {
      connection: redisConnection,
      concurrency: 5,
    },
  );

  worker.on('completed', job => {
    logger.info({ jobId: job.id, documentId: job.data.documentId }, 'Job completed successfully');
  });

  worker.on('failed', (job, err) => {
    logger.error(
      { jobId: job?.id, documentId: job?.data.documentId, err: err.message },
      'Job attempt failed',
    );
  });

  const shutdownManager = getShutdownManager(config.SHUTDOWN_TIMEOUT_MS);
  shutdownManager.registerCleanupHook('bullmq_worker', async () => {
    await worker.close();
  });
  shutdownManager.setupSignalHandlers();
}

startWorker().catch(err => {
  // eslint-disable-next-line no-console
  console.error('Fatal error during worker startup:', err);
  process.exit(1);
});
