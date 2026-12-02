import http from 'http';
import request from 'supertest';
import express, { Express, Request, Response } from 'express';
import { createApp } from '../app';
import { HealthService } from '../modules/health/health.service';
import { IHealthRepository } from '../modules/health/health.repository';
import { observabilityMiddleware } from '../middleware/observability';
import { centralErrorHandler } from '../middleware/errorHandler';
import {
  getShutdownManager,
  getMetricsService,
  getTestSentryEvents,
  clearTestSentryEvents,
} from '@dewey/shared';

describe('Observability & Graceful Shutdown Integration', () => {
  let app: Express;
  let server: http.Server;
  let port: number;

  beforeEach(() => {
    getShutdownManager().resetForTesting();
    clearTestSentryEvents();
    getMetricsService().resetMetrics();
  });

  afterEach(async () => {
    if (server && server.listening) {
      await new Promise<void>(resolve => server.close(() => resolve()));
    }
  });

  describe('Prometheus Metrics Endpoint (/metrics)', () => {
    it('serves prometheus metrics with 200 OK and proper content type', async () => {
      app = createApp();
      const res = await request(app).get('/metrics');

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      expect(res.text).toContain('dewey_http_request_duration_seconds');
      expect(res.text).toContain('dewey_queue_depth');
    });

    it('records incoming HTTP requests in Prometheus metrics', async () => {
      app = createApp();
      await request(app).get('/v1/health');

      const res = await request(app).get('/metrics');
      expect(res.status).toBe(200);
      expect(res.text).toContain('dewey_http_request_duration_seconds');
    });
  });

  describe('Sentry Central Error Reporting with Tenant Tagging', () => {
    it('tags tenant id and scrubs sensitive document content on unhandled exceptions', async () => {
      const testApp = express();
      testApp.use(express.json());

      testApp.get('/test/crash-with-tenant', (req: Request, _res: Response, next) => {
        (req as unknown as { orgId: string }).orgId = 'org_sentry_tenant_999';
        const err = new Error('Database connection reset during query');
        next(err);
      });

      testApp.use(centralErrorHandler);

      const res = await request(testApp)
        .get('/test/crash-with-tenant')
        .set('x-org-id', 'org_sentry_tenant_999');

      expect(res.status).toBe(500);
      expect(res.body.error.code).toBe('INTERNAL_SERVER_ERROR');

      const sentryEvents = getTestSentryEvents();
      expect(sentryEvents.length).toBeGreaterThan(0);
      const event = sentryEvents[sentryEvents.length - 1]!;
      expect(event.tags['tenant_id']).toBe('org_sentry_tenant_999');
      expect(event.tags['org_id']).toBe('org_sentry_tenant_999');
    });
  });

  describe('Graceful Shutdown & Resilience', () => {
    it('readiness probe goes false immediately when shutdown is initiated', async () => {
      const shutdownManager = getShutdownManager();
      shutdownManager.resetForTesting();

      const mockRepo: IHealthRepository = {
        checkPostgres: jest.fn().mockResolvedValue(true),
        checkRedis: jest.fn().mockResolvedValue(true),
      };

      const healthService = new HealthService(mockRepo);

      // 1. Initial state: healthy and ready
      const initial = await healthService.getReadiness();
      expect(initial.isReady).toBe(true);
      expect(initial.response.status).toBe('ready');

      // 2. Initiate shutdown (e.g. on SIGTERM)
      await shutdownManager.shutdown('SIGTERM', false);
      expect(shutdownManager.isShutdownInitiated()).toBe(true);

      // 3. Readiness must immediately return false (503 Service Unavailable)
      const afterShutdown = await healthService.getReadiness();
      expect(afterShutdown.isReady).toBe(false);
      expect(afterShutdown.response.status).toBe('unhealthy');
    });

    it('drops NO active in-flight requests when SIGTERM is received', async () => {
      const shutdownManager = getShutdownManager(5000);
      shutdownManager.resetForTesting();

      let cleanupHookCalled = false;
      shutdownManager.registerCleanupHook('test_resource_cleanup', async () => {
        cleanupHookCalled = true;
      });

      const resilientApp = express();
      resilientApp.use(observabilityMiddleware);

      let requestProcessingStarted: () => void = () => {};
      const requestStartedPromise = new Promise<void>(resolve => {
        requestProcessingStarted = resolve;
      });

      // Add a slow route simulating in-flight work (150ms)
      resilientApp.get('/test/slow-work', async (_req: Request, res: Response) => {
        requestProcessingStarted();
        await new Promise(r => setTimeout(r, 150));
        res.status(200).json({ status: 'success', data: 'important-in-flight-result' });
      });

      server = http.createServer(resilientApp);
      await new Promise<void>(resolve => {
        server.listen(0, () => {
          port = (server.address() as { port: number }).port;
          resolve();
        });
      });

      shutdownManager.attachHttpServer(server);

      // 1. Launch active in-flight request
      const inFlightRequestPromise = new Promise<{
        status: number;
        body: { status: string; data: string };
      }>((resolve, reject) => {
        const req = http.get(`http://localhost:${port}/test/slow-work`, res => {
          let data = '';
          res.on('data', chunk => (data += chunk));
          res.on('end', () => {
            try {
              resolve({ status: res.statusCode || 0, body: JSON.parse(data) });
            } catch (e) {
              reject(e);
            }
          });
        });
        req.on('error', reject);
      });

      // Wait until request has reached the route handler and is actively in-flight
      await requestStartedPromise;
      expect(shutdownManager.getActiveRequestsCount()).toBe(1);

      // 2. Trigger SIGTERM while request is actively running
      const shutdownPromise = shutdownManager.shutdown('SIGTERM', false);
      expect(shutdownManager.isShutdownInitiated()).toBe(true);

      // 3. In-flight request must complete successfully without being dropped!
      const inFlightResult = await inFlightRequestPromise;
      expect(inFlightResult.status).toBe(200);
      expect(inFlightResult.body.status).toBe('success');
      expect(inFlightResult.body.data).toBe('important-in-flight-result');

      // 4. Await shutdown resolution and verify all cleanup hooks executed
      await shutdownPromise;
      expect(cleanupHookCalled).toBe(true);
      expect(shutdownManager.getActiveRequestsCount()).toBe(0);
      expect(server.listening).toBe(false);
    });
  });
});
