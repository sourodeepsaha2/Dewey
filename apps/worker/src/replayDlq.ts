import {
  getDlqQueue,
  enqueueIngestionJob,
  closeQueues,
  closeRedis,
  logger,
  IngestionJobPayload,
} from '@dewey/shared';

export interface ReplayOptions {
  orgId?: string;
  limit?: number;
  dryRun?: boolean;
}

export interface ReplayResult {
  inspected: number;
  replayed: number;
  skipped: number;
  replayedDocumentIds: string[];
}

export interface DlqJobLike {
  id?: string;
  data: IngestionJobPayload;
  remove(): Promise<void>;
}

export interface DlqQueueLike {
  getJobs(types: string[], start?: number, end?: number): Promise<DlqJobLike[]>;
}

export async function replayDeadLetterJobs(
  options: ReplayOptions = {},
  deps: {
    dlqQueue?: DlqQueueLike;
    enqueue?: (payload: IngestionJobPayload) => Promise<unknown>;
  } = {},
): Promise<ReplayResult> {
  const dlq = deps.dlqQueue ?? (getDlqQueue() as unknown as DlqQueueLike);
  const enqueue = deps.enqueue ?? enqueueIngestionJob;
  const limit = options.limit ?? 50;

  const jobs = await dlq.getJobs(['waiting', 'failed', 'delayed', 'completed'], 0, limit - 1);

  const result: ReplayResult = {
    inspected: jobs.length,
    replayed: 0,
    skipped: 0,
    replayedDocumentIds: [],
  };

  for (const job of jobs) {
    if (options.orgId && job.data.orgId !== options.orgId) {
      result.skipped += 1;
      continue;
    }

    if (options.dryRun) {
      result.replayed += 1;
      result.replayedDocumentIds.push(job.data.documentId);
      continue;
    }

    await enqueue(job.data);
    await job.remove();
    result.replayed += 1;
    result.replayedDocumentIds.push(job.data.documentId);
  }

  return result;
}

function parseArgs(argv: string[]): ReplayOptions {
  const options: ReplayOptions = {};
  for (const arg of argv) {
    if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg.startsWith('--org-id=')) {
      options.orgId = arg.slice('--org-id='.length);
    } else if (arg.startsWith('--limit=')) {
      const parsed = parseInt(arg.slice('--limit='.length), 10);
      if (!Number.isNaN(parsed) && parsed > 0) {
        options.limit = parsed;
      }
    }
  }
  return options;
}

if (require.main === module) {
  const opts = parseArgs(process.argv.slice(2));
  replayDeadLetterJobs(opts)
    .then(async summary => {
      logger.info({ summary, options: opts }, 'DLQ replay completed');
      await closeQueues();
      await closeRedis();
      process.exit(0);
    })
    .catch(async err => {
      logger.error({ err }, 'DLQ replay failed');
      await closeQueues().catch(() => {});
      await closeRedis().catch(() => {});
      process.exit(1);
    });
}
