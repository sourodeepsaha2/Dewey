import request from 'supertest';
import express, { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { centralErrorHandler } from './errorHandler';
import { requestIdMiddleware } from './requestId';
import { AppError } from '@dewey/shared';
import { validateRequest } from './validate';

describe('Central Error Handler Middleware', () => {
  function createTestApp() {
    const app = express();
    app.use(express.json());
    app.use(requestIdMiddleware);

    app.get('/test/app-error', () => {
      throw AppError.notFound('Custom resource not found', { id: 123 });
    });

    app.get('/test/bad-request', () => {
      throw AppError.badRequest('Invalid parameter supplied');
    });

    app.post(
      '/test/validation',
      validateRequest({
        body: z.object({
          email: z.string().email(),
          count: z.number().int().positive(),
        }),
      }),
      (_req: Request, res: Response) => {
        res.status(200).json({ ok: true });
      },
    );

    app.get('/test/unhandled-error', () => {
      throw new Error('Unexpected crash in service');
    });

    app.use((_req: Request, _res: Response, next: NextFunction) => {
      next(AppError.notFound('Route not found'));
    });

    app.use(centralErrorHandler);
    return app;
  }

  const app = createTestApp();

  it('handles AppError and serializes standard JSON error response', async () => {
    const res = await request(app).get('/test/app-error');

    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'Custom resource not found',
        details: { id: 123 },
      },
    });
  });

  it('handles Zod validation errors and returns 422 with issues', async () => {
    const res = await request(app)
      .post('/test/validation')
      .send({ email: 'invalid-email', count: -5 });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.error.details)).toBe(true);
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('handles malformed JSON body errors with 400 BAD_REQUEST', async () => {
    const res = await request(app)
      .post('/test/validation')
      .set('Content-Type', 'application/json')
      .send('{"badJson": ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_REQUEST');
  });

  it('safely catches unhandled exceptions and returns 500 without leaking internals', async () => {
    const res = await request(app).get('/test/unhandled-error');

    expect(res.status).toBe(500);
    expect(res.body).toEqual({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Internal server error',
      },
    });
  });

  it('returns 404 for nonexistent routes', async () => {
    const res = await request(app).get('/nonexistent-path');

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
