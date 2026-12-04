import express from 'express';
import request from 'supertest';
import { createContentTypeGuard } from './contentTypeGuard';
import { centralErrorHandler } from './errorHandler';

describe('contentTypeGuard', () => {
  const buildApp = () => {
    const app = express();
    app.use(createContentTypeGuard());
    app.use(express.json());
    app.post('/v1/chat', (_req, res) => res.json({ ok: true }));
    app.post('/v1/billing/webhook', (_req, res) => res.json({ received: true }));
    app.get('/v1/health', (_req, res) => res.json({ status: 'ok' }));
    app.use(centralErrorHandler);
    return app;
  };

  it('allows application/json payloads on POST routes', async () => {
    const res = await request(buildApp())
      .post('/v1/chat')
      .set('Content-Type', 'application/json')
      .send({ message: 'hello' })
      .expect(200);

    expect(res.body.ok).toBe(true);
  });

  it('rejects unsupported text/plain payloads with 415', async () => {
    const res = await request(buildApp())
      .post('/v1/chat')
      .set('Content-Type', 'text/plain')
      .send('raw text body')
      .expect(415);

    expect(res.body.error.code).toBe('BAD_REQUEST');
    expect(res.body.error.message).toContain('Unsupported Content-Type');
  });

  it('allows GET requests and empty-body POST requests without Content-Type', async () => {
    const app = buildApp();
    await request(app).get('/v1/health').expect(200);
    await request(app).post('/v1/chat').expect(200);
  });

  it('skips excluded webhook routes', async () => {
    const res = await request(buildApp())
      .post('/v1/billing/webhook')
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from('stripe-raw'))
      .expect(200);

    expect(res.body.received).toBe(true);
  });
});
