import express from 'express';
import request from 'supertest';
import { createSecurityHeadersMiddleware } from './securityHeaders';

describe('securityHeadersMiddleware', () => {
  it('sets hardened security headers on responses', async () => {
    const app = express();
    app.use(createSecurityHeadersMiddleware({ enableHsts: true }));
    app.get('/ping', (_req, res) => res.json({ ok: true }));

    const res = await request(app).get('/ping').expect(200);

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(res.headers['strict-transport-security']).toContain('max-age=31536000');
  });

  it('handles CORS preflight for allowed origins and exposes rate limit headers', async () => {
    const app = express();
    app.use(
      createSecurityHeadersMiddleware({
        allowedOrigins: ['https://app.dewey.io'],
        enableHsts: false,
      }),
    );
    app.post('/v1/chat', (_req, res) => res.json({ ok: true }));

    const res = await request(app)
      .options('/v1/chat')
      .set('Origin', 'https://app.dewey.io')
      .expect(204);

    expect(res.headers['access-control-allow-origin']).toBe('https://app.dewey.io');
    expect(res.headers['vary']).toBe('Origin');
    expect(res.headers['access-control-expose-headers']).toContain('RateLimit-Remaining');
    expect(res.headers['access-control-expose-headers']).toContain('X-Request-Id');
  });

  it('does not echo Access-Control-Allow-Origin for disallowed origins', async () => {
    const app = express();
    app.use(
      createSecurityHeadersMiddleware({
        allowedOrigins: ['https://trusted.example.com'],
      }),
    );
    app.get('/v1/health', (_req, res) => res.json({ ok: true }));

    const res = await request(app)
      .get('/v1/health')
      .set('Origin', 'https://evil.example.com')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });
});
