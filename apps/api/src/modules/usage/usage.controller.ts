import { Request, Response, NextFunction } from 'express';
import { UsageModuleService } from './usage.service';
import { AppError } from '@dewey/shared';

export class UsageController {
  constructor(private readonly service = new UsageModuleService()) {}

  getUsage = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenant = req.tenant;
      if (!tenant || !tenant.orgId) {
        throw AppError.unauthorized('Authentication context required');
      }

      if (req.params.orgId && req.params.orgId !== tenant.orgId) {
        throw AppError.forbidden('Authenticated credentials do not match route organization');
      }

      const summary = await this.service.getUsage(tenant.orgId);
      res.status(200).json(summary);
    } catch (err) {
      next(err);
    }
  };
}
