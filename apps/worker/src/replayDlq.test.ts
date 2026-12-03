import { IngestionJobPayload } from '@dewey/shared';
import { replayDeadLetterJobs, DlqJobLike, DlqQueueLike } from './replayDlq';

function makeJob(orgId: string, documentId: string): DlqJobLike & { removed: boolean } {
  const payload: IngestionJobPayload = {
    jobId: `job-${documentId}`,
    documentId,
    orgId,
    storageKey: `${orgId}/${documentId}`,
    mimeType: 'text/plain',
  };
  const job = {
    id: `dlq-${documentId}`,
    data: payload,
    removed: false,
    remove: jest.fn(async () => {
      job.removed = true;
    }),
  };
  return job;
}

describe('replayDeadLetterJobs', () => {
  it('re-enqueues matching jobs and removes them from the DLQ', async () => {
    const job1 = makeJob('org-a', 'doc-1');
    const job2 = makeJob('org-b', 'doc-2');
    const dlqQueue: DlqQueueLike = {
      getJobs: jest.fn().mockResolvedValue([job1, job2]),
    };
    const enqueue = jest.fn().mockResolvedValue(undefined);

    const res = await replayDeadLetterJobs({ orgId: 'org-a' }, { dlqQueue, enqueue });

    expect(res).toEqual({
      inspected: 2,
      replayed: 1,
      skipped: 1,
      replayedDocumentIds: ['doc-1'],
    });
    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue).toHaveBeenCalledWith(job1.data);
    expect(job1.remove).toHaveBeenCalledTimes(1);
    expect(job2.remove).not.toHaveBeenCalled();
  });

  it('supports dry-run mode without re-enqueueing or removing jobs', async () => {
    const job1 = makeJob('org-a', 'doc-1');
    const dlqQueue: DlqQueueLike = {
      getJobs: jest.fn().mockResolvedValue([job1]),
    };
    const enqueue = jest.fn().mockResolvedValue(undefined);

    const res = await replayDeadLetterJobs({ dryRun: true }, { dlqQueue, enqueue });

    expect(res.replayed).toBe(1);
    expect(res.replayedDocumentIds).toEqual(['doc-1']);
    expect(enqueue).not.toHaveBeenCalled();
    expect(job1.remove).not.toHaveBeenCalled();
  });
});
