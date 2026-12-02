import request from 'supertest';
import { createApp } from '../../app';
import { HealthService } from './health.service';
import { IHealthRepository } from './health.repository';
import { healthResponseSchema, readyResponseSchema } from './health.schemas';

describe('Health & Readiness Endpoints', () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    app = createApp();
  });

  describe('GET /health (Liveness)', () => {
    it('returns 200 OK and matches the healthResponseSchema', async () => {
      const res = await request(app).get('/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(typeof res.body.timestamp).toBe('string');

      const parsed = healthResponseSchema.safeParse(res.body);
      expect(parsed.success).toBe(true);
    });

    it('returns 200 OK on /v1/health alias', async () => {
      const res = await request(app).get('/v1/health');

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
    });

    it('attaches X-Request-Id header to the response', async () => {
      const res = await request(app).get('/health');
      expect(res.headers['x-request-id']).toBeDefined();
    });
  });

  describe('HealthService & Readiness Probe', () => {
    it('returns ready status when all downstream dependencies are healthy', async () => {
      const mockRepo: IHealthRepository = {
        checkPostgres: jest.fn().mockResolvedValue(true),
        checkRedis: jest.fn().mockResolvedValue(true),
      };

      const service = new HealthService(mockRepo);
      const { isReady, response } = await service.getReadiness();

      expect(isReady).toBe(true);
      expect(response.status).toBe('ready');
      expect(response.checks.postgres).toBe('ok');
      expect(response.checks.redis).toBe('ok');

      const parsed = readyResponseSchema.safeParse(response);
      expect(parsed.success).toBe(true);
    });

    it('returns unhealthy status when Postgres is down', async () => {
      const mockRepo: IHealthRepository = {
        checkPostgres: jest.fn().mockResolvedValue(false),
        checkRedis: jest.fn().mockResolvedValue(true),
      };

      const service = new HealthService(mockRepo);
      const { isReady, response } = await service.getReadiness();

      expect(isReady).toBe(false);
      expect(response.status).toBe('unhealthy');
      expect(response.checks.postgres).toBe('down');
      expect(response.checks.redis).toBe('ok');
    });

    it('returns unhealthy status when Redis is down', async () => {
      const mockRepo: IHealthRepository = {
        checkPostgres: jest.fn().mockResolvedValue(true),
        checkRedis: jest.fn().mockResolvedValue(false),
      };

      const service = new HealthService(mockRepo);
      const { isReady, response } = await service.getReadiness();

      expect(isReady).toBe(false);
      expect(response.status).toBe('unhealthy');
      expect(response.checks.postgres).toBe('ok');
      expect(response.checks.redis).toBe('down');
    });
  });
});
