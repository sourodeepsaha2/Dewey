import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { Pool } from 'pg';
import fs from 'fs';
import path from 'path';
import request from 'supertest';
import { createApp } from '../app';
import { loadConfig, withTenant, closePool, closeRedis, closeQueues } from '@dewey/shared';

// Integration test suite using Testcontainers
describe('Multi-Tenant Isolation, Authentication & RLS (Testcontainers)', () => {
  jest.setTimeout(120000);

  let container: StartedTestContainer;
  let adminPool: Pool;
  let appPool: Pool;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    // 1. Spin up PostgreSQL 16 container with pgvector using Testcontainers
    container = await new GenericContainer('pgvector/pgvector:pg16')
      .withEnvironment({
        POSTGRES_DB: 'dewey_test',
        POSTGRES_USER: 'postgres',
        POSTGRES_PASSWORD: 'postgres_password',
      })
      .withExposedPorts(5432)
      .start();

    const host = container.getHost();
    const port = container.getMappedPort(5432);

    // 2. Connect as superuser (postgres) to apply schema and provision rag_app role
    adminPool = new Pool({
      host,
      port,
      user: 'postgres',
      password: 'postgres_password',
      database: 'dewey_test',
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

    // 3. Configure application environment to connect as non-owner role rag_app
    process.env.DB_HOST = host;
    process.env.DB_PORT = port.toString();
    process.env.DB_NAME = 'dewey_test';
    process.env.DB_USER = 'rag_app';
    process.env.DB_PASSWORD = 'rag_app_password';
    process.env.DB_ADMIN_USER = 'postgres';
    process.env.DB_ADMIN_PASSWORD = 'postgres_password';
    process.env.JWT_SECRET = 'super_secret_test_jwt_key_32_characters_minimum!';

    loadConfig({
      DB_HOST: host,
      DB_PORT: port.toString(),
      DB_NAME: 'dewey_test',
      DB_USER: 'rag_app',
      DB_PASSWORD: 'rag_app_password',
      JWT_SECRET: process.env.JWT_SECRET,
    });

    // 4. Initialize application pool connected as non-owner role rag_app
    appPool = new Pool({
      host,
      port,
      user: 'rag_app',
      password: 'rag_app_password',
      database: 'dewey_test',
    });

    app = createApp();
  });

  afterAll(async () => {
    await closeQueues().catch(() => {});
    await closeRedis().catch(() => {});
    await closePool().catch(() => {});
    if (appPool) await appPool.end().catch(() => {});
    if (adminPool) await adminPool.end().catch(() => {});
    if (container) await container.stop().catch(() => {});
  });

  interface TenantContext {
    user: { id: string; email: string; name: string };
    org: { id: string; name: string; slug: string };
    accessToken: string;
    apiKey: { id: string; prefix: string; rawKey: string };
  }

  let orgA: TenantContext;
  let orgB: TenantContext;

  it('proves a user in Org A cannot read or write anything in Org B through JWT', async () => {
    // 1. Register Org A and User A
    const regResA = await request(app)
      .post('/v1/auth/register')
      .send({
        email: 'user-a@tenant-a.com',
        password: 'Password123!',
        name: 'User A',
        orgName: 'Tenant A',
        orgSlug: 'tenant-a',
      })
      .expect(201);

    orgA = {
      user: regResA.body.user,
      org: regResA.body.org,
      accessToken: regResA.body.tokens.accessToken,
      apiKey: { id: '', prefix: '', rawKey: '' },
    };

    // 2. Register Org B and User B
    const regResB = await request(app)
      .post('/v1/auth/register')
      .send({
        email: 'user-b@tenant-b.com',
        password: 'Password123!',
        name: 'User B',
        orgName: 'Tenant B',
        orgSlug: 'tenant-b',
      })
      .expect(201);

    orgB = {
      user: regResB.body.user,
      org: regResB.body.org,
      accessToken: regResB.body.tokens.accessToken,
      apiKey: { id: '', prefix: '', rawKey: '' },
    };

    // 3. User A writes a document to Org A
    const docResA = await request(app)
      .post(`/v1/orgs/${orgA.org.id}/documents`)
      .set('Authorization', `Bearer ${orgA.accessToken}`)
      .send({
        title: 'Org A Confidential Document',
        content: 'Top secret strategy for Org A.',
      });

    expect([201, 202]).toContain(docResA.status);
    expect(docResA.body.id).toBeDefined();

    // 4. User A attempts to write a document to Org B -> BLOCKED (403 Forbidden)
    const crossWriteRes = await request(app)
      .post(`/v1/orgs/${orgB.org.id}/documents`)
      .set('Authorization', `Bearer ${orgA.accessToken}`)
      .send({
        title: 'Malicious Cross-Tenant Document',
        content: 'Injected content into Org B',
      });

    expect(crossWriteRes.status).toBe(403);

    // 5. User A attempts to read documents from Org B -> BLOCKED (403 Forbidden)
    const crossReadRes = await request(app)
      .get(`/v1/orgs/${orgB.org.id}/documents`)
      .set('Authorization', `Bearer ${orgA.accessToken}`);

    expect(crossReadRes.status).toBe(403);

    // 6. User B reads documents from Org B -> Only Org B documents returned (0 documents, Org A data invisible)
    const readBRes = await request(app)
      .get(`/v1/orgs/${orgB.org.id}/documents`)
      .set('Authorization', `Bearer ${orgB.accessToken}`)
      .expect(200);

    expect(Array.isArray(readBRes.body)).toBe(true);
    expect(readBRes.body).toHaveLength(0);
  });

  it('proves a user in Org A cannot read or write anything in Org B through API key', async () => {
    // 1. Create API key for Org A
    const keyResA = await request(app)
      .post(`/v1/orgs/${orgA.org.id}/api-keys`)
      .set('Authorization', `Bearer ${orgA.accessToken}`)
      .send({
        name: 'Org A Ingestion Key',
        scopes: ['docs:write', 'docs:read'],
      })
      .expect(201);

    orgA.apiKey = {
      id: keyResA.body.id,
      prefix: keyResA.body.prefix,
      rawKey: keyResA.body.rawKey,
    };

    // 2. Create API key for Org B
    const keyResB = await request(app)
      .post(`/v1/orgs/${orgB.org.id}/api-keys`)
      .set('Authorization', `Bearer ${orgB.accessToken}`)
      .send({
        name: 'Org B Ingestion Key',
        scopes: ['docs:write', 'docs:read'],
      })
      .expect(201);

    orgB.apiKey = {
      id: keyResB.body.id,
      prefix: keyResB.body.prefix,
      rawKey: keyResB.body.rawKey,
    };

    // 3. API Key A writes a document in Org A -> SUCCESS
    const apiKeyDocRes = await request(app)
      .post(`/v1/orgs/${orgA.org.id}/documents`)
      .set('X-API-Key', orgA.apiKey.rawKey)
      .send({
        title: 'Org A API Key Doc',
        content: 'Data written using API Key A',
      });

    expect([201, 202]).toContain(apiKeyDocRes.status);

    // 4. API Key A attempts to write document to Org B -> BLOCKED (403 Forbidden)
    const crossApiKeyWrite = await request(app)
      .post(`/v1/orgs/${orgB.org.id}/documents`)
      .set('X-API-Key', orgA.apiKey.rawKey)
      .send({
        title: 'Cross-Tenant Key Infiltration',
        content: 'Attempted write to Org B',
      });

    expect(crossApiKeyWrite.status).toBe(403);

    // 5. API Key A attempts to read documents from Org B -> BLOCKED (403 Forbidden)
    const crossApiKeyRead = await request(app)
      .get(`/v1/orgs/${orgB.org.id}/documents`)
      .set('X-API-Key', orgA.apiKey.rawKey);

    expect(crossApiKeyRead.status).toBe(403);

    // 6. API Key B reads Org B -> Returns 0 documents (Org A data completely isolated)
    const listB = await request(app)
      .get(`/v1/orgs/${orgB.org.id}/documents`)
      .set('X-API-Key', orgB.apiKey.rawKey)
      .expect(200);

    expect(listB.body).toHaveLength(0);
  });

  it('proves that a revoked or expired key is rejected and that raw keys are never stored', async () => {
    // 1. Create an expired API Key for Org A
    const pastDate = new Date(Date.now() - 3600000).toISOString();
    const expiredRes = await request(app)
      .post(`/v1/orgs/${orgA.org.id}/api-keys`)
      .set('Authorization', `Bearer ${orgA.accessToken}`)
      .send({
        name: 'Expired Key',
        scopes: ['docs:read'],
        expiresAt: pastDate,
      })
      .expect(201);

    const expiredRawKey = expiredRes.body.rawKey;

    // Attempting to query with expired key -> REJECTED (401 Unauthorized)
    const expiredUsage = await request(app)
      .get(`/v1/orgs/${orgA.org.id}/documents`)
      .set('X-API-Key', expiredRawKey);

    expect(expiredUsage.status).toBe(401);
    expect(expiredUsage.body.error.code).toBe('UNAUTHORIZED');

    // 2. Revoke active API Key A
    await request(app)
      .delete(`/v1/orgs/${orgA.org.id}/api-keys/${orgA.apiKey.id}`)
      .set('Authorization', `Bearer ${orgA.accessToken}`)
      .expect(200);

    // Attempting to query with revoked key -> REJECTED (401 Unauthorized)
    const revokedUsage = await request(app)
      .get(`/v1/orgs/${orgA.org.id}/documents`)
      .set('X-API-Key', orgA.apiKey.rawKey);

    expect(revokedUsage.status).toBe(401);
    expect(revokedUsage.body.error.code).toBe('UNAUTHORIZED');

    // 3. Inspect database directly: verify raw keys are never stored
    const dbKeys = await adminPool.query('SELECT id, prefix, key_hash FROM api_keys');
    expect(dbKeys.rows.length).toBeGreaterThan(0);

    for (const row of dbKeys.rows) {
      // Must be 64-character SHA-256 hex string
      expect(row.key_hash).toMatch(/^[a-f0-9]{64}$/);
      // Raw key format 'rag_live_' must NOT appear anywhere in stored records
      expect(row.key_hash).not.toContain('rag_live_');
      expect(row.prefix).not.toContain('rag_live_');
    }
  });

  it('proves PostgreSQL RLS blocks a deliberately unscoped query', async () => {
    // 1. Query directly as non-owner role rag_app outside withTenant (no app.current_org set)
    const unscopedRes = await appPool.query('SELECT * FROM documents');

    // Row-Level Security blocks all rows when app.current_org is unset / null
    expect(unscopedRes.rows).toHaveLength(0);

    // 2. Even a query deliberately filtering by Org A's ID fails under RLS when session context is missing
    const bypassAttemptRes = await appPool.query('SELECT * FROM documents WHERE org_id = $1', [
      orgA.org.id,
    ]);
    expect(bypassAttemptRes.rows).toHaveLength(0);

    // 3. Querying inside withTenant for Org A returns Org A documents
    const scopedResA = await withTenant(orgA.org.id, async client => {
      const res = await client.query('SELECT * FROM documents');
      return res.rows;
    });
    expect(scopedResA.length).toBeGreaterThan(0);

    // 4. Querying inside withTenant for Org B does NOT return Org A documents
    const scopedResB = await withTenant(orgB.org.id, async client => {
      const res = await client.query('SELECT * FROM documents');
      return res.rows;
    });
    expect(scopedResB).toHaveLength(0);
  });
});
