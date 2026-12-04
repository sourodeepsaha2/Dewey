import express, { Request, Response, NextFunction } from 'express';
import request from 'supertest';
import { OrgsController } from './orgs.controller';
import { OrgsService } from './orgs.service';
import { IOrgsRepository } from './orgs.repository';
import { OrgSettings } from './orgs.schemas';
import { centralErrorHandler } from '../../middleware/errorHandler';

describe('OrgsController & OrgsService', () => {
  const orgId = '11111111-2222-3333-4444-555555555555';

  const baseSettings: OrgSettings = {
    id: orgId,
    name: 'Acme Corp',
    slug: 'acme',
    plan: 'pro',
    monthlyTokenQuota: 2000000,
    rateLimitRpm: 300,
    maxDocuments: 1000,
    piiRedactionEnabled: false,
  };

  function buildTestApp(repo: IOrgsRepository, tenantOrgId = orgId) {
    const app = express();
    app.use(express.json());
    app.use((req: Request, _res: Response, next: NextFunction) => {
      req.tenant = { orgId: tenantOrgId, role: 'admin', authType: 'jwt' };
      next();
    });

    const controller = new OrgsController(new OrgsService(repo));
    app.get('/v1/orgs/:orgId/settings', controller.getSettings);
    app.patch('/v1/orgs/:orgId/settings', controller.updateSettings);
    app.use(centralErrorHandler);
    return app;
  }

  it('returns organization settings for authenticated tenant', async () => {
    const repo: IOrgsRepository = {
      getSettings: jest.fn().mockResolvedValue(baseSettings),
      updateSettings: jest.fn(),
    };

    const res = await request(buildTestApp(repo))
      .get(`/v1/orgs/${orgId}/settings`)
      .expect(200);

    expect(res.body.settings).toEqual(baseSettings);
  });

  it('updates piiRedactionEnabled via PATCH', async () => {
    const updated = { ...baseSettings, piiRedactionEnabled: true };
    const repo: IOrgsRepository = {
      getSettings: jest.fn(),
      updateSettings: jest.fn().mockResolvedValue(updated),
    };

    const res = await request(buildTestApp(repo))
      .patch(`/v1/orgs/${orgId}/settings`)
      .send({ piiRedactionEnabled: true })
      .expect(200);

    expect(res.body.settings.piiRedactionEnabled).toBe(true);
    expect(repo.updateSettings).toHaveBeenCalledWith(orgId, { piiRedactionEnabled: true });
  });

  it('rejects cross-tenant orgId mismatch with 403', async () => {
    const repo: IOrgsRepository = {
      getSettings: jest.fn(),
      updateSettings: jest.fn(),
    };

    await request(buildTestApp(repo))
      .get('/v1/orgs/99999999-9999-9999-9999-999999999999/settings')
      .expect(403);
  });

  it('rejects empty PATCH body with 422 validation error', async () => {
    const repo: IOrgsRepository = {
      getSettings: jest.fn(),
      updateSettings: jest.fn(),
    };

    await request(buildTestApp(repo))
      .patch(`/v1/orgs/${orgId}/settings`)
      .send({})
      .expect(422);
  });
});
