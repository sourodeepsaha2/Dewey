import { Request, Response, NextFunction } from 'express';
import { ApiKeysService } from './apiKeys.service';
import { AppError } from '@dewey/shared';

export class ApiKeysController {
  constructor(private readonly apiKeysService: ApiKeysService = new ApiKeysService()) {}

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = typeof req.params.orgId === 'string' ? req.params.orgId : undefined;
      if (!orgId) throw AppError.badRequest('Missing orgId route parameter');

      const result = await this.apiKeysService.createApiKey(orgId, req.body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  };

  public list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = typeof req.params.orgId === 'string' ? req.params.orgId : undefined;
      if (!orgId) throw AppError.badRequest('Missing orgId route parameter');

      const result = await this.apiKeysService.listApiKeys(orgId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public delete = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = typeof req.params.orgId === 'string' ? req.params.orgId : undefined;
      const keyId = typeof req.params.keyId === 'string' ? req.params.keyId : undefined;
      if (!orgId || !keyId) throw AppError.badRequest('Missing orgId or keyId parameter');

      const result = await this.apiKeysService.deleteApiKey(orgId, keyId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
