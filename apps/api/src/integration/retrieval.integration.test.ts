import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createApp } from '../app';
import {
  loadConfig,
  withTenant,
  closePool,
  closeRedis,
  closeQueues,
  MockEmbeddingProvider,
} from '@dewey/shared';
import { RetrievalService } from '../modules/retrieval/retrieval.service';
import { RetrievalRepository } from '../modules/retrieval/retrieval.repository';

describe('Hybrid Retrieval, Tenant Isolation & SSE Chat (Testcontainers)', () => {
  jest.setTimeout(120000);

  let container: StartedTestContainer;
  let adminPool: Pool;
  let appPool: Pool;
  let app: ReturnType<typeof createApp>;

  let orgAId: string;
  let orgAToken: string;
  let orgBId: string;
  let orgBToken: string;

  let docAId: string;
  let docBId: string;

  const embeddingProvider = new MockEmbeddingProvider();
  let retrievalService: RetrievalService;

  beforeAll(async () => {
    // 1. Spin up PostgreSQL 16 container with pgvector
    container = await new GenericContainer('pgvector/pgvector:pg16')
      .withEnvironment({
        POSTGRES_DB: 'dewey_retrieval_test',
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
      database: 'dewey_retrieval_test',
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

    // 3. Configure application environment
    process.env.DB_HOST = host;
    process.env.DB_PORT = port.toString();
    process.env.DB_NAME = 'dewey_retrieval_test';
    process.env.DB_USER = 'rag_app';
    process.env.DB_PASSWORD = 'rag_app_password';
    process.env.DB_ADMIN_USER = 'postgres';
    process.env.DB_ADMIN_PASSWORD = 'postgres_password';
    process.env.JWT_SECRET = 'retrieval_test_jwt_secret_32_characters_minimum!';

    loadConfig({
      DB_HOST: host,
      DB_PORT: port.toString(),
      DB_NAME: 'dewey_retrieval_test',
      DB_USER: 'rag_app',
      DB_PASSWORD: 'rag_app_password',
      JWT_SECRET: process.env.JWT_SECRET,
    });

    appPool = new Pool({
      host,
      port,
      user: 'rag_app',
      password: 'rag_app_password',
      database: 'dewey_retrieval_test',
    });

    app = createApp();
    retrievalService = new RetrievalService(new RetrievalRepository(), embeddingProvider);

    // 4. Register Org A and Org B
    const resA = await request(app)
      .post('/v1/auth/register')
      .send({
        email: 'alice@alpha-corp.io',
        password: 'Password123!',
        name: 'Alice Alpha',
        orgName: 'Alpha Corporation',
        orgSlug: 'alpha-corp',
      })
      .expect(201);

    orgAId = resA.body.org.id;
    orgAToken = resA.body.tokens.accessToken;

    const resB = await request(app)
      .post('/v1/auth/register')
      .send({
        email: 'bob@beta-industries.com',
        password: 'Password123!',
        name: 'Bob Beta',
        orgName: 'Beta Industries',
        orgSlug: 'beta-ind',
      })
      .expect(201);

    orgBId = resB.body.org.id;
    orgBToken = resB.body.tokens.accessToken;

    // 5. Seed Documents and Chunks inside each tenant's transaction boundary
    const alphaText = 'Alpha secret financials: Q3 revenue exceeded projections by 200 percent.';
    const embeddingsA = await embeddingProvider.embedBatch([alphaText]);
    const alphaEmbedding = embeddingsA[0]!;

    await withTenant(orgAId, async client => {
      const docRes = await client.query(
        `INSERT INTO documents (org_id, title, status, content_hash)
         VALUES ($1, $2, 'completed', 'hash-alpha-1')
         RETURNING id`,
        [orgAId, 'Alpha Financial Report'],
      );
      docAId = docRes.rows[0].id;

      await client.query(
        `INSERT INTO document_chunks (org_id, document_id, chunk_index, page_number, content, embedding, metadata)
         VALUES ($1, $2, 0, 1, $3, $4::vector, $5::jsonb)`,
        [
          orgAId,
          docAId,
          alphaText,
          `[${alphaEmbedding.join(',')}]`,
          JSON.stringify({ category: 'finance' }),
        ],
      );
    });

    const betaText =
      'Beta proprietary architecture: quantum lattice protocol operates on port 9099.';
    const embeddingsB = await embeddingProvider.embedBatch([betaText]);
    const betaEmbedding = embeddingsB[0]!;

    await withTenant(orgBId, async client => {
      const docRes = await client.query(
        `INSERT INTO documents (org_id, title, status, content_hash)
         VALUES ($1, $2, 'completed', 'hash-beta-1')
         RETURNING id`,
        [orgBId, 'Beta Blueprint'],
      );
      docBId = docRes.rows[0].id;

      await client.query(
        `INSERT INTO document_chunks (org_id, document_id, chunk_index, page_number, content, embedding, metadata)
         VALUES ($1, $2, 0, 2, $3, $4::vector, $5::jsonb)`,
        [
          orgBId,
          docBId,
          betaText,
          `[${betaEmbedding.join(',')}]`,
          JSON.stringify({ category: 'architecture' }),
        ],
      );
    });
  });

  afterAll(async () => {
    await closeQueues().catch(() => {});
    await closeRedis().catch(() => {});
    await closePool().catch(() => {});
    if (appPool) await appPool.end().catch(() => {});
    if (adminPool) await adminPool.end().catch(() => {});
    if (container) await container.stop().catch(() => {});
  });

  it('proves a tenant can NEVER retrieve another tenant chunks (Cross-Tenant Isolation)', async () => {
    // Org A deliberately queries with words and concepts matching Org B's private chunk
    const orgAResults = await retrievalService.search(orgAId, {
      queryText: 'Beta proprietary architecture quantum lattice protocol port 9099',
      topK: 10,
    });

    // None of Org B's documents or chunks should ever be returned to Org A
    expect(orgAResults.some(c => c.documentId === docBId || c.content.includes('lattice'))).toBe(
      false,
    );
    expect(orgAResults.every(c => c.documentId === docAId)).toBe(true);

    // Org B deliberately queries with words and concepts matching Org A's private chunk
    const orgBResults = await retrievalService.search(orgBId, {
      queryText: 'Alpha secret financials revenue exceeded projections',
      topK: 10,
    });

    // None of Org A's documents or chunks should ever be returned to Org B
    expect(orgBResults.some(c => c.documentId === docAId || c.content.includes('financials'))).toBe(
      false,
    );
    expect(orgBResults.every(c => c.documentId === docBId)).toBe(true);
  });

  it('proves hybrid retrieval correctly fuses full-text (tsvector) and vector similarity (pgvector)', async () => {
    // Org A queries for its own content
    const results = await retrievalService.search(orgAId, {
      queryText: 'Alpha revenue projections',
      topK: 5,
      rrfK: 60,
    });

    expect(results).toHaveLength(1);
    expect(results[0]?.documentId).toBe(docAId);
    expect(results[0]?.documentTitle).toBe('Alpha Financial Report');
    expect(results[0]?.pageNumber).toBe(1);
    expect(results[0]?.content).toContain('revenue exceeded projections');
    // RRF score must be strictly positive
    expect(results[0]?.score).toBeGreaterThan(0);
  });

  it('proves metadata filtering works within tenant boundary', async () => {
    // Filter matching category
    const matching = await retrievalService.search(orgAId, {
      queryText: 'revenue',
      filter: { category: 'finance' },
    });
    expect(matching).toHaveLength(1);

    // Filter with non-matching category
    const nonMatching = await retrievalService.search(orgAId, {
      queryText: 'revenue',
      filter: { category: 'engineering' },
    });
    expect(nonMatching).toHaveLength(0);
  });

  it('proves POST /v1/chat streams SSE tokens and only cites tenant verified documents', async () => {
    // Org A chat
    const resA = await request(app)
      .post('/v1/chat')
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        message: 'What were the Q3 financial results?',
        topK: 5,
      })
      .expect(200);

    expect(resA.headers['content-type']).toContain('text/event-stream');

    const bodyTextA = resA.text;
    expect(bodyTextA).toContain('event: token');
    expect(bodyTextA).toContain('event: citation');
    expect(bodyTextA).toContain('"documentTitle":"Alpha Financial Report"');
    expect(bodyTextA).not.toContain('Beta Blueprint');
    expect(bodyTextA).toContain('event: done');
    expect(bodyTextA).toContain('data: [DONE]');

    // Org B chat
    const resB = await request(app)
      .post('/v1/chat')
      .set('Authorization', `Bearer ${orgBToken}`)
      .send({
        message: 'What port does the architecture protocol use?',
        topK: 5,
      })
      .expect(200);

    const bodyTextB = resB.text;
    expect(bodyTextB).toContain('"documentTitle":"Beta Blueprint"');
    expect(bodyTextB).not.toContain('Alpha Financial Report');
  });

  it('proves POST /v1/chat fails with 401 when unauthenticated', async () => {
    await request(app).post('/v1/chat').send({ message: 'Hello' }).expect(401);
  });
});
