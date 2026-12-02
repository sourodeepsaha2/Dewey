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
  SemanticCache,
  UsageService,
  getPool,
} from '@dewey/shared';

describe('Protection, Rate Limiting, Quotas, Semantic Cache & Billing (Testcontainers)', () => {
  jest.setTimeout(120000);

  let container: StartedTestContainer;
  let adminPool: Pool;
  let appPool: Pool;
  let app: ReturnType<typeof createApp>;

  let orgAId: string;
  let orgAToken: string;
  let orgAApiKey: string;

  let orgBId: string;

  beforeAll(async () => {
    // 1. Spin up PostgreSQL 16 container with pgvector using Testcontainers
    container = await new GenericContainer('pgvector/pgvector:pg16')
      .withEnvironment({
        POSTGRES_DB: 'dewey_protection_test',
        POSTGRES_USER: 'postgres',
        POSTGRES_PASSWORD: 'postgres_password',
      })
      .withExposedPorts(5432)
      .start();

    const host = container.getHost();
    const port = container.getMappedPort(5432);

    // 2. Connect as superuser to apply schema and provision rag_app role
    adminPool = new Pool({
      host,
      port,
      user: 'postgres',
      password: 'postgres_password',
      database: 'dewey_protection_test',
    });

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

    // 3. Configure application environment to connect as non-owner role rag_app
    process.env.DB_HOST = host;
    process.env.DB_PORT = port.toString();
    process.env.DB_NAME = 'dewey_protection_test';
    process.env.DB_USER = 'rag_app';
    process.env.DB_PASSWORD = 'rag_app_password';
    process.env.DB_ADMIN_USER = 'postgres';
    process.env.DB_ADMIN_PASSWORD = 'postgres_password';
    process.env.JWT_SECRET = 'super_secret_test_jwt_key_32_characters_minimum!';

    loadConfig({
      DB_HOST: host,
      DB_PORT: port.toString(),
      DB_NAME: 'dewey_protection_test',
      DB_USER: 'rag_app',
      DB_PASSWORD: 'rag_app_password',
      JWT_SECRET: process.env.JWT_SECRET,
    });

    appPool = new Pool({
      host,
      port,
      user: 'rag_app',
      password: 'rag_app_password',
      database: 'dewey_protection_test',
    });

    app = createApp();

    // 4. Register Org A
    const resOrgA = await request(app).post('/v1/auth/register').send({
      email: 'alice@alpha.test',
      password: 'Password123!',
      name: 'Alice Alpha',
      orgName: 'Alpha Corp',
      orgSlug: 'alpha-corp',
    });
    expect(resOrgA.status).toBe(201);
    orgAId = resOrgA.body.org.id;
    orgAToken = resOrgA.body.tokens.accessToken;

    // Create an API key for Org A
    const resKeyA = await request(app)
      .post(`/v1/orgs/${orgAId}/api-keys`)
      .set('Authorization', `Bearer ${orgAToken}`)
      .send({
        name: 'Alpha Read Key',
        scopes: ['docs:read', 'chat:read'],
      });
    expect(resKeyA.status).toBe(201);
    orgAApiKey = resKeyA.body.rawKey;

    // 5. Register Org B
    const resOrgB = await request(app).post('/v1/auth/register').send({
      email: 'bob@beta.test',
      password: 'Password123!',
      name: 'Bob Beta',
      orgName: 'Beta Corp',
      orgSlug: 'beta-corp',
    });
    expect(resOrgB.status).toBe(201);
    orgBId = resOrgB.body.org.id;
  });

  afterAll(async () => {
    await closeQueues().catch(() => {});
    await closeRedis().catch(() => {});
    await closePool().catch(() => {});
    if (appPool) await appPool.end().catch(() => {});
    if (adminPool) await adminPool.end().catch(() => {});
    if (container) await container.stop().catch(() => {});
  });

  describe('Token-Bucket Rate Limiter under concurrent requests', () => {
    it('holds under 20 concurrent requests with limit=10: exactly 10 succeed, 10 return 429 with headers', async () => {
      // Set Org A rate limit to 10 RPM in database
      await adminPool.query('UPDATE organizations SET rate_limit_rpm = 10 WHERE id = $1', [orgAId]);

      // Fire 20 concurrent requests using Org A's API key
      const requests = Array.from({ length: 20 }, () =>
        request(app)
          .get(`/v1/orgs/${orgAId}/documents`)
          .set('Authorization', `Bearer ${orgAApiKey}`),
      );

      const responses = await Promise.all(requests);

      const successes = responses.filter(r => r.status === 200);
      const rateLimited = responses.filter(r => r.status === 429);

      expect(successes.length).toBe(10);
      expect(rateLimited.length).toBe(10);

      // Verify RateLimit and Retry-After headers on 429 responses
      const first429 = rateLimited[0];
      expect(first429).toBeDefined();
      expect(first429?.headers['ratelimit-limit']).toBe('10');
      expect(first429?.headers['ratelimit-remaining']).toBe('0');
      expect(first429?.headers['retry-after']).toBeDefined();
      expect(Number(first429?.headers['retry-after'])).toBeGreaterThan(0);
      expect(first429?.headers['ratelimit-reset']).toBeDefined();
      expect(first429?.body).toMatchObject({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: expect.stringContaining('Rate limit exceeded'),
        },
      });
    });
  });

  describe('Monthly Token Quota Enforcement', () => {
    it('blocks requests and returns 402 when monthly quota is reached', async () => {
      const usageService = new UsageService();

      // 1. Initial check: Org A has 0 tokens used, 100,000 monthly quota
      const initialSummary = await usageService.getUsageSummary(orgAId);
      expect(initialSummary.usedTokensThisMonth).toBe(0);
      expect(initialSummary.monthlyQuota).toBe(100000);

      // 2. Insert usage events directly into Org A's tenant partition totaling 100,000 tokens
      await withTenant(orgAId, async client => {
        await client.query(
          `INSERT INTO usage_events (org_id, event_type, model, prompt_tokens, completion_tokens, total_tokens, cost_cents, cache_hit)
           VALUES ($1, 'chat', 'gpt-4o', 60000, 40000, 100000, 45.0, false)`,
          [orgAId],
        );
      });

      // 3. Verify usage summary reports quota exhausted
      const exhaustedSummary = await usageService.getUsageSummary(orgAId);
      expect(exhaustedSummary.usedTokensThisMonth).toBe(100000);
      expect(exhaustedSummary.remainingTokensThisMonth).toBe(0);

      // 4. Checking monthly quota for Org A must throw 402 PAYMENT_REQUIRED
      await expect(usageService.checkMonthlyQuota(orgAId)).rejects.toMatchObject({
        statusCode: 402,
        code: 'PAYMENT_REQUIRED',
        message: expect.stringContaining('Monthly token quota'),
      });

      // 5. Org B has not exhausted its quota and continues to succeed
      const orgBCheck = await usageService.checkMonthlyQuota(orgBId);
      expect(orgBCheck.usedTokens).toBe(0);
      expect(orgBCheck.quota).toBe(100000);
    });

    it('GET /v1/usage returns daily aggregates and cost per tenant', async () => {
      const res = await request(app)
        .get(`/v1/orgs/${orgAId}/usage`)
        .set('Authorization', `Bearer ${orgAToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        orgId: orgAId,
        plan: 'starter',
        monthlyQuota: 100000,
        usedTokensThisMonth: 100000,
        remainingTokensThisMonth: 0,
        totalCostThisMonthCents: 45,
        dailyUsage: expect.any(Array),
      });
      expect(res.body.dailyUsage.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Semantic Cache Isolation', () => {
    it('proves cached answers match for similar queries and never cross tenants', async () => {
      const cache = new SemanticCache();

      // Vector dimension: 1536 (OpenAI / standard RAG dimension)
      const embeddingA = new Array(1536).fill(0.02);
      const queryEmbeddingA = new Array(1536).fill(0.0201); // Near-identical vector (>0.99 cosine similarity)

      const sampleCitations = [
        {
          sourceNumber: 1,
          documentId: 'doc-alpha-1',
          documentTitle: 'Alpha Security Policy',
          chunkId: 'chunk-alpha-101',
          page: 2,
        },
      ];

      // 1. Store answer in Org A's cache
      await cache.set(
        orgAId,
        'How does Dewey enforce tenant boundaries?',
        embeddingA,
        'Dewey enforces boundaries using PostgreSQL RLS with app.current_org.',
        sampleCitations,
      );

      // 2. Lookup by Org A with similar query vector: matches!
      const hitA = await cache.findMatch(orgAId, queryEmbeddingA, 0.9);
      expect(hitA).not.toBeNull();
      expect(hitA?.response).toBe(
        'Dewey enforces boundaries using PostgreSQL RLS with app.current_org.',
      );
      expect(hitA?.citations).toHaveLength(1);
      expect(hitA?.citations[0]?.documentTitle).toBe('Alpha Security Policy');
      expect(hitA?.score).toBeGreaterThanOrEqual(0.95);

      // 3. Lookup by Org B with identical vector: must return null (strict tenant isolation)
      const hitB = await cache.findMatch(orgBId, queryEmbeddingA, 0.9);
      expect(hitB).toBeNull();
    });
  });

  describe('Stripe Webhook Idempotency & Plan Upgrade', () => {
    const webhookEventId = 'evt_test_checkout_complete_987654';

    it('processes checkout.session.completed, updates org plan, and ignores duplicates', async () => {
      const eventPayload = {
        id: webhookEventId,
        object: 'event',
        api_version: '2026-11-18.endive',
        type: 'checkout.session.completed',
        data: {
          object: {
            id: 'cs_test_mock_session_123',
            object: 'checkout.session',
            client_reference_id: orgAId,
            metadata: {
              plan: 'pro',
              orgId: orgAId,
            },
            payment_status: 'paid',
          },
        },
      };

      // 1. Send first webhook event
      const res1 = await request(app).post('/v1/billing/webhook').send(eventPayload);

      expect(res1.status).toBe(200);
      expect(res1.body).toMatchObject({ received: true });

      // Verify Org A is upgraded in PostgreSQL
      const pool = getPool();
      const orgCheck = await pool.query(
        'SELECT plan, monthly_token_quota, rate_limit_rpm, max_documents FROM organizations WHERE id = $1',
        [orgAId],
      );
      expect(orgCheck.rows[0]).toEqual({
        plan: 'pro',
        monthly_token_quota: '2000000',
        rate_limit_rpm: 300,
        max_documents: 1000,
      });

      // 2. Send duplicate webhook event with identical id
      const res2 = await request(app).post('/v1/billing/webhook').send(eventPayload);

      expect(res2.status).toBe(200);
      expect(res2.body).toEqual({ received: true, duplicate: true });

      // Verify stripe_events contains exactly one entry for this event ID
      const eventCheck = await pool.query(
        'SELECT id, event_type, status FROM stripe_events WHERE id = $1',
        [webhookEventId],
      );
      expect(eventCheck.rows.length).toBe(1);
      expect(eventCheck.rows[0].id).toBe(webhookEventId);
    });
  });
});
