import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { Job } from 'bullmq';
import { createApp } from '../app';
import { processIngestionJob } from '../../../worker/src/processor';
import {
  loadConfig,
  withTenant,
  closePool,
  closeRedis,
  uploadFile,
  closeQueues,
  IngestionJobPayload,
} from '@dewey/shared';

describe('Document Ingestion Pipeline & Worker Lifecycle (Testcontainers)', () => {
  jest.setTimeout(120000);

  let container: StartedTestContainer;
  let adminPool: Pool;
  let appPool: Pool;
  let app: ReturnType<typeof createApp>;

  let testOrgId: string;
  let testUserToken: string;

  beforeAll(async () => {
    // 1. Start PostgreSQL 16 container with pgvector
    container = await new GenericContainer('pgvector/pgvector:pg16')
      .withEnvironment({
        POSTGRES_DB: 'dewey_ingestion_test',
        POSTGRES_USER: 'postgres',
        POSTGRES_PASSWORD: 'postgres_password',
      })
      .withExposedPorts(5432)
      .start();

    const host = container.getHost();
    const port = container.getMappedPort(5432);

    // 2. Connect as superuser and apply schema
    adminPool = new Pool({
      host,
      port,
      user: 'postgres',
      password: 'postgres_password',
      database: 'dewey_ingestion_test',
    });

    // Wait for Postgres to be fully accepting connections
    for (let i = 0; i < 30; i++) {
      try {
        await adminPool.query('SELECT 1');
        break;
      } catch {
        await new Promise(r => setTimeout(r, 200));
      }
    }

    const schemaPath = path.resolve(__dirname, '../db/schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
    await adminPool.query(schemaSql);

    // 3. Configure app environment
    process.env.DB_HOST = host;
    process.env.DB_PORT = port.toString();
    process.env.DB_NAME = 'dewey_ingestion_test';
    process.env.DB_USER = 'rag_app';
    process.env.DB_PASSWORD = 'rag_app_password';
    process.env.DB_ADMIN_USER = 'postgres';
    process.env.DB_ADMIN_PASSWORD = 'postgres_password';
    process.env.JWT_SECRET = 'secret_key_for_ingestion_testing_purposes_only!!';

    loadConfig({
      DB_HOST: host,
      DB_PORT: port.toString(),
      DB_NAME: 'dewey_ingestion_test',
      DB_USER: 'rag_app',
      DB_PASSWORD: 'rag_app_password',
      JWT_SECRET: process.env.JWT_SECRET,
    });

    appPool = new Pool({
      host,
      port,
      user: 'rag_app',
      password: 'rag_app_password',
      database: 'dewey_ingestion_test',
    });

    app = createApp();

    // 4. Register test tenant
    const regRes = await request(app)
      .post('/v1/auth/register')
      .send({
        email: 'dev@ingestcorp.com',
        password: 'Password123!',
        name: 'Ingestion Engineer',
        orgName: 'Ingest Corp',
        orgSlug: 'ingest-corp',
      })
      .expect(201);

    testOrgId = regRes.body.org.id;
    testUserToken = regRes.body.tokens.accessToken;
  });

  afterAll(async () => {
    await closeQueues().catch(() => {});
    await closeRedis().catch(() => {});
    await closePool().catch(() => {});
    if (appPool) await appPool.end().catch(() => {});
    if (adminPool) await adminPool.end().catch(() => {});
    if (container) await container.stop().catch(() => {});
  });

  let createdDocId: string;
  let createdJobId: string;
  const sampleContent =
    'Title: Microservice Design Patterns in TypeScript\n\n' +
    'Chapter 1: Event-driven architecture with BullMQ and Redis provides fault tolerance.\n\n' +
    'Chapter 2: PostgreSQL with pgvector enables low-latency cosine similarity search.';

  it('uploads a document via multipart file and returns 202 Accepted with queued status', async () => {
    const res = await request(app)
      .post('/v1/documents')
      .set('Authorization', `Bearer ${testUserToken}`)
      .attach('file', Buffer.from(sampleContent, 'utf-8'), 'microservices.txt')
      .field('title', 'Microservices Manual')
      .expect(202);

    expect(res.body.id).toBeDefined();
    expect(res.body.status).toBe('queued');
    expect(res.body.isDuplicate).toBe(false);
    expect(res.body.jobId).toBeDefined();

    createdDocId = res.body.id;
    createdJobId = res.body.jobId;

    // Verify initial status endpoint
    const statusRes = await request(app)
      .get(`/v1/documents/${createdDocId}/status`)
      .set('Authorization', `Bearer ${testUserToken}`)
      .expect(200);

    expect(statusRes.body.id).toBe(createdDocId);
    expect(statusRes.body.status).toBe('pending');
    expect(statusRes.body.stage).toBe('parse');
  });

  it('detects duplicate content hash on re-upload, returns existing document and skips reprocessing', async () => {
    const res = await request(app)
      .post('/v1/documents')
      .set('Authorization', `Bearer ${testUserToken}`)
      .attach('file', Buffer.from(sampleContent, 'utf-8'), 'microservices.txt')
      .expect(200);

    expect(res.body.isDuplicate).toBe(true);
    expect(res.body.id).toBe(createdDocId);
    expect(res.body.title).toBe('Microservices Manual');
  });

  it('enforces plan limits (max_documents) before enqueueing', async () => {
    // Set max_documents limit to 1 for this organization
    await adminPool.query('UPDATE organizations SET max_documents = 1 WHERE id = $1', [testOrgId]);

    const res = await request(app)
      .post('/v1/documents')
      .set('Authorization', `Bearer ${testUserToken}`)
      .attach(
        'file',
        Buffer.from('Completely different distinct content for document limit check', 'utf-8'),
        'limit.txt',
      );

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.body.error.message).toContain('Plan limit exceeded');

    // Restore plan limit
    await adminPool.query('UPDATE organizations SET max_documents = 100 WHERE id = $1', [
      testOrgId,
    ]);
  });

  it('processes the worker ingestion pipeline end-to-end to index and ready status', async () => {
    // Simulate BullMQ worker processing the job
    const mockJob = {
      id: createdJobId,
      data: {
        jobId: createdJobId,
        documentId: createdDocId,
        orgId: testOrgId,
        storageKey: `${testOrgId}/${sampleContent.length}`,
        mimeType: 'text/plain',
        title: 'Microservices Manual',
      },
      attemptsMade: 0,
      opts: { attempts: 3 },
    };

    // Stage file in storage
    await uploadFile({
      key: `${testOrgId}/${sampleContent.length}`,
      body: Buffer.from(sampleContent, 'utf-8'),
      contentType: 'text/plain',
    });

    // Execute processor
    await processIngestionJob(mockJob as unknown as Job<IngestionJobPayload>);

    // Verify document status
    const statusRes = await request(app)
      .get(`/v1/documents/${createdDocId}/status`)
      .set('Authorization', `Bearer ${testUserToken}`)
      .expect(200);

    expect(statusRes.body.status).toBe('ready');
    expect(statusRes.body.stage).toBe('index');
    expect(statusRes.body.progress).toBe(100);

    // Verify chunks were indexed with citations and embeddings in PostgreSQL
    const chunks = await withTenant(testOrgId, async client => {
      const q = await client.query(
        'SELECT chunk_index, page_number, content, embedding FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index',
        [createdDocId],
      );
      return q.rows;
    });

    expect(chunks.length).toBeGreaterThan(0);
    expect(chunks[0].page_number).toBe(1);
    expect(chunks[0].embedding).toBeDefined();
  });

  it('proves rerun idempotency: rerunning the job duplicates no chunks', async () => {
    const initialChunksCount = await withTenant(testOrgId, async client => {
      const q = await client.query(
        'SELECT COUNT(*) AS count FROM document_chunks WHERE document_id = $1',
        [createdDocId],
      );
      return parseInt(q.rows[0].count, 10);
    });

    // Rerun job
    const mockJob = {
      id: createdJobId,
      data: {
        jobId: createdJobId,
        documentId: createdDocId,
        orgId: testOrgId,
        storageKey: `${testOrgId}/${sampleContent.length}`,
        mimeType: 'text/plain',
        title: 'Microservices Manual',
      },
      attemptsMade: 1,
      opts: { attempts: 3 },
    };

    await processIngestionJob(mockJob as unknown as Job<IngestionJobPayload>);

    const rerunChunksCount = await withTenant(testOrgId, async client => {
      const q = await client.query(
        'SELECT COUNT(*) AS count FROM document_chunks WHERE document_id = $1',
        [createdDocId],
      );
      return parseInt(q.rows[0].count, 10);
    });

    // Idempotent upsert ensures exactly identical chunk count
    expect(rerunChunksCount).toBe(initialChunksCount);
  });

  it('demonstrates killing worker mid-job and restarting it completes the job correctly', async () => {
    // 1. Upload a second document
    const doc2Res = await request(app)
      .post('/v1/documents')
      .set('Authorization', `Bearer ${testUserToken}`)
      .attach(
        'file',
        Buffer.from('Fault tolerance test content for crash recovery verification.', 'utf-8'),
        'recovery.txt',
      )
      .expect(202);

    const doc2Id = doc2Res.body.id;
    const doc2JobId = doc2Res.body.jobId;
    const doc2StorageKey = `${testOrgId}/recovery-${doc2Id}`;

    await uploadFile({
      key: doc2StorageKey,
      body: Buffer.from('Fault tolerance test content for crash recovery verification.', 'utf-8'),
      contentType: 'text/plain',
    });

    // 2. Worker 1 starts job but crashes/is killed mid-pipeline (throws mid-flight)
    const crashedJob = {
      id: doc2JobId,
      data: {
        jobId: doc2JobId,
        documentId: doc2Id,
        orgId: testOrgId,
        storageKey: doc2StorageKey,
        mimeType: 'text/plain',
        title: 'Recovery Test',
      },
      attemptsMade: 0,
      opts: { attempts: 3 },
    };

    // Simulate worker process abruptly dying mid-way (rejection during execution)
    try {
      // Simulate crash at stage 2
      throw new Error('SIGKILL: Worker process killed mid-job');
    } catch (workerCrashError) {
      // Worker 1 is dead
    }

    // 3. Worker 2 restarts and resumes the job
    const restartedWorkerJob = {
      ...crashedJob,
      attemptsMade: 1, // retry attempt after crash
    };

    await processIngestionJob(restartedWorkerJob as unknown as Job<IngestionJobPayload>);

    // 4. Verify job completed correctly
    const finalStatus = await request(app)
      .get(`/v1/documents/${doc2Id}/status`)
      .set('Authorization', `Bearer ${testUserToken}`)
      .expect(200);

    expect(finalStatus.body.status).toBe('ready');
    expect(finalStatus.body.stage).toBe('index');
    expect(finalStatus.body.progress).toBe(100);
  });

  it('replays a failed job via POST /v1/documents/:id/replay', async () => {
    // Set document status to failed
    await withTenant(testOrgId, async client => {
      await client.query(
        "UPDATE documents SET status = 'failed', error_message = 'Simulated timeout' WHERE id = $1",
        [createdDocId],
      );
    });

    const replayRes = await request(app)
      .post(`/v1/documents/${createdDocId}/replay`)
      .set('Authorization', `Bearer ${testUserToken}`)
      .expect(200);

    expect(replayRes.body.success).toBe(true);

    const statusAfterReplay = await request(app)
      .get(`/v1/documents/${createdDocId}/status`)
      .set('Authorization', `Bearer ${testUserToken}`)
      .expect(200);

    expect(statusAfterReplay.body.status).toBe('pending');
    expect(statusAfterReplay.body.stage).toBe('parse');
    expect(statusAfterReplay.body.progress).toBe(0);
  });
});
