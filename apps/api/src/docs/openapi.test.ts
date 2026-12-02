import request from 'supertest';
import { createApp } from '../app';

describe('OpenAPI Specification Documentation', () => {
  const app = createApp();

  it('serves the OpenAPI 3.0 specification JSON at /v1/openapi.json', async () => {
    const res = await request(app).get('/v1/openapi.json');

    expect(res.status).toBe(200);
    expect(res.body.openapi).toBe('3.0.3');
    expect(res.body.info.title).toContain('Dewey');
    expect(res.body.paths['/health']).toBeDefined();
    expect(res.body.paths['/ready']).toBeDefined();
  });
});
