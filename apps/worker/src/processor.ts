import { Job } from 'bullmq';
import {
  IngestionJobPayload,
  downloadFile,
  defaultParserRegistry,
  defaultChunkingStrategy,
  getEmbeddingProvider,
  withTenant,
  getDlqQueue,
  getPool,
  logger,
  sanitizeIngestedChunk,
  redactPII,
  DOCUMENT_INGESTION_QUEUE,
  traceQueueJob,
  traceEmbedding,
  getMetricsService,
  captureExceptionWithTenant,
} from '@dewey/shared';

export interface ProgressUpdate {
  stage: 'parse' | 'chunk' | 'embed' | 'index' | 'completed' | 'failed';
  progress: number;
  status?: 'queued' | 'processing' | 'completed' | 'failed' | 'dead_letter';
  errorMessage?: string;
}

export async function updateJobState(
  jobId: string,
  orgId: string,
  update: ProgressUpdate,
): Promise<void> {
  const pool = getPool();
  await withTenant(
    orgId,
    async client => {
      await client.query(
        `UPDATE ingestion_jobs
       SET stage = $1,
           progress = $2,
           status = COALESCE($3, status),
           error_message = $4,
           updated_at = NOW()
       WHERE id = $5 AND org_id = $6`,
        [
          update.stage,
          update.progress,
          update.status || null,
          update.errorMessage || null,
          jobId,
          orgId,
        ],
      );
    },
    pool,
  );
}

export async function processIngestionJob(job: Job<IngestionJobPayload>): Promise<void> {
  const payload = job.data;
  const { jobId, documentId, orgId, storageKey, mimeType, sourceUri, title } = payload;

  logger.info(
    { jobId, documentId, orgId, stage: 'starting' },
    'Processing document ingestion pipeline',
  );

  let currentStage: 'parse' | 'chunk' | 'embed' | 'index' = 'parse';

  return traceQueueJob(
    {
      queue: DOCUMENT_INGESTION_QUEUE,
      jobId,
      stage: 'ingestion',
      orgId,
      documentId,
    },
    async () => {
      try {
        // -------------------------------------------------------------
        // STAGE 1: PARSE
        // -------------------------------------------------------------
        currentStage = 'parse';
        const startParse = process.hrtime();
        await updateJobState(jobId, orgId, { stage: 'parse', progress: 10, status: 'processing' });

        const fileBuffer = await downloadFile(storageKey);
        const parser = defaultParserRegistry.getParser(mimeType, sourceUri);
        const parsedDoc = await parser.parse(fileBuffer, { url: sourceUri, title });

        if (parsedDoc.pages.length === 0) {
          throw new Error('Document parser returned 0 readable pages');
        }

        const parseDiff = process.hrtime(startParse);
        getMetricsService().recordJobDuration('parse', 'success', parseDiff[0] + parseDiff[1] / 1e9);
        await updateJobState(jobId, orgId, { stage: 'parse', progress: 25 });

        // -------------------------------------------------------------
        // STAGE 2: CHUNK (Recursive Splitter)
        // -------------------------------------------------------------
        currentStage = 'chunk';
        const startChunk = process.hrtime();
        await updateJobState(jobId, orgId, { stage: 'chunk', progress: 30 });

        const chunks = await defaultChunkingStrategy.chunk(parsedDoc.pages, {
          targetTokens: 500,
          overlapPercentage: 0.12,
        });

        if (chunks.length === 0) {
          throw new Error('Chunking strategy generated 0 chunks');
        }

        // Check organization PII redaction setting
        let piiRedactionEnabled = false;
        await withTenant(orgId, async client => {
          const orgRes = await client.query<{ pii_redaction_enabled: boolean }>(
            'SELECT pii_redaction_enabled FROM organizations WHERE id = $1',
            [orgId],
          );
          if (orgRes.rows.length > 0) {
            piiRedactionEnabled = Boolean(orgRes.rows[0]?.pii_redaction_enabled);
          }
        });

        // Strip instruction-like patterns and optionally redact PII in chunks
        for (const chunk of chunks) {
          const sanitizeResult = sanitizeIngestedChunk(chunk.content);
          chunk.content = sanitizeResult.sanitizedContent;
          if (sanitizeResult.flagged) {
            chunk.metadata = {
              ...chunk.metadata,
              flaggedInstructions: true,
              detectedInjectionPatterns: sanitizeResult.detectedPatterns,
            };
          }

          if (piiRedactionEnabled) {
            const piiResult = redactPII(chunk.content);
            chunk.content = piiResult.redactedText;
            if (piiResult.hasPII) {
              chunk.metadata = {
                ...chunk.metadata,
                piiRedacted: true,
                detectedPIITypes: piiResult.detectedTypes,
              };
            }
          }
        }

        const chunkDiff = process.hrtime(startChunk);
        getMetricsService().recordJobDuration('chunk', 'success', chunkDiff[0] + chunkDiff[1] / 1e9);
        await updateJobState(jobId, orgId, { stage: 'chunk', progress: 50 });

        // -------------------------------------------------------------
        // STAGE 3: EMBED (Batched with backoff)
        // -------------------------------------------------------------
        currentStage = 'embed';
        const startEmbed = process.hrtime();
        await updateJobState(jobId, orgId, { stage: 'embed', progress: 55 });

        const embeddingProvider = getEmbeddingProvider();
        const texts = chunks.map(c => c.content);

        const embeddings = await traceEmbedding(
          {
            provider: 'openai',
            model: 'text-embedding-3-small',
            batchSize: texts.length,
            orgId,
          },
          async () => embeddingProvider.embedBatch(texts),
        );

        if (embeddings.length !== chunks.length) {
          throw new Error(
            `Embeddings count mismatch: generated ${embeddings.length} embeddings for ${chunks.length} chunks`,
          );
        }

        const embedDiff = process.hrtime(startEmbed);
        const embedSec = embedDiff[0] + embedDiff[1] / 1e9;
        getMetricsService().recordEmbedding('openai', 'text-embedding-3-small', embedSec);
        getMetricsService().recordJobDuration('embed', 'success', embedSec);
        await updateJobState(jobId, orgId, { stage: 'embed', progress: 75 });

        // -------------------------------------------------------------
        // STAGE 4: INDEX (Idempotent Upsert into document_chunks)
        // -------------------------------------------------------------
        currentStage = 'index';
        const startIndex = process.hrtime();
        await updateJobState(jobId, orgId, { stage: 'index', progress: 80 });

        await withTenant(orgId, async client => {
          // Upsert chunks with ON CONFLICT (document_id, chunk_index)
          for (let i = 0; i < chunks.length; i++) {
            const chunk = chunks[i]!;
            const embedding = embeddings[i]!;
            const embeddingStr = `[${embedding.join(',')}]`;

            await client.query(
              `INSERT INTO document_chunks (
                 org_id, document_id, chunk_index, page_number, content, embedding, metadata
               )
               VALUES ($1, $2, $3, $4, $5, $6::vector, $7)
               ON CONFLICT (document_id, chunk_index)
               DO UPDATE SET
                 page_number = EXCLUDED.page_number,
                 content = EXCLUDED.content,
                 embedding = EXCLUDED.embedding,
                 metadata = EXCLUDED.metadata`,
              [
                orgId,
                documentId,
                chunk.chunkIndex,
                chunk.pageNumber,
                chunk.content,
                embeddingStr,
                JSON.stringify(chunk.metadata || {}),
              ],
            );
          }

          // Mark document ready
          await client.query(
            `UPDATE documents
             SET status = 'ready', updated_at = NOW()
             WHERE id = $1 AND org_id = $2`,
            [documentId, orgId],
          );

          // Mark job completed
          await client.query(
            `UPDATE ingestion_jobs
             SET status = 'completed', stage = 'index', progress = 100, updated_at = NOW()
             WHERE id = $1 AND org_id = $2`,
            [jobId, orgId],
          );
        });

        const indexDiff = process.hrtime(startIndex);
        getMetricsService().recordJobDuration('index', 'success', indexDiff[0] + indexDiff[1] / 1e9);

        logger.info(
          { jobId, documentId, chunksCount: chunks.length },
          'Document ingestion pipeline completed successfully',
        );
      } catch (err) {
        const errorMessage = (err as Error).message;
        logger.error({ jobId, documentId, err: errorMessage, currentStage }, 'Ingestion pipeline failed at stage');
        getMetricsService().recordJobDuration(currentStage, 'failed', 0.1);

        captureExceptionWithTenant(err, {
          orgId,
          tags: {
            jobId,
            documentId,
            stage: currentStage,
          },
        });

        const currentAttempt = job.attemptsMade + 1;
        const maxAttempts = job.opts.attempts || 3;

        if (currentAttempt >= maxAttempts) {
          // Max retries exceeded -> Dead Letter Queue
          logger.warn({ jobId, documentId }, 'Routing failed job to dead-letter queue');

          await withTenant(orgId, async client => {
            await client.query(
              `UPDATE ingestion_jobs
               SET status = 'dead_letter',
                   error_message = $1,
                   retry_count = $2,
                   updated_at = NOW()
               WHERE id = $3 AND org_id = $4`,
              [errorMessage, currentAttempt, jobId, orgId],
            );

            await client.query(
              `UPDATE documents
               SET status = 'failed', error_message = $1, updated_at = NOW()
               WHERE id = $2 AND org_id = $3`,
              [errorMessage, documentId, orgId],
            );
          });

          await getDlqQueue().add(`dlq-${documentId}`, payload);
        } else {
          // Retryable failure
          await withTenant(orgId, async client => {
            await client.query(
              `UPDATE ingestion_jobs
               SET status = 'failed',
                   error_message = $1,
                   retry_count = $2,
                   updated_at = NOW()
               WHERE id = $3 AND org_id = $4`,
              [errorMessage, currentAttempt, jobId, orgId],
            );
          });
        }

        throw err;
      }
    },
  );
}
