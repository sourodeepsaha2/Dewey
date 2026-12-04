import { Request, Response, NextFunction } from 'express';
import { AppError } from '@dewey/shared';
import { OrgsService } from './orgs.service';
import { updateOrgSettingsSchema } from './orgs.schemas';

export class OrgsController {
  constructor(private readonly service: OrgsService = new OrgsService()) {}

  getSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenant = req.tenant;
      if (!tenant?.orgId) {
        throw AppError.unauthorized('Authentication context required');
      }
      if (req.params.orgId && req.params.orgId !== tenant.orgId) {
        throw AppError.forbidden('Authenticated credentials do not match route organization');
      }
      const settings = await this.service.getSettings(tenant.orgId);
      res.status(200).json({ settings });
    } catch (err) {
      next(err);
    }
  };

  updateSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenant = req.tenant;
      if (!tenant?.orgId) {
        throw AppError.unauthorized('Authentication context required');
      }
      if (req.params.orgId && req.params.orgId !== tenant.orgId) {
        throw AppError.forbidden('Authenticated credentials do not match route organization');
      }
      const parsed = updateOrgSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw AppError.validation('Invalid organization settings payload', parsed.error.flatten());
      }
      const settings = await this.service.updateSettings(tenant.orgId, parsed.data);
      res.status(200).json({ settings });
    } catch (err) {
      next(err);
    }
  };
}
