import { Request, Response, NextFunction } from 'express';
import { DocumentsService } from './documents.service';
import { AppError } from '@dewey/shared';

export class DocumentsController {
  constructor(private readonly docsService: DocumentsService = new DocumentsService()) {}

  private resolveOrgId(req: Request): string {
    const orgId =
      (typeof req.params.orgId === 'string' ? req.params.orgId : undefined) || req.tenant?.orgId;
    if (!orgId) {
      throw AppError.badRequest('Tenant organization context is required');
    }
    return orgId;
  }

  public create = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = this.resolveOrgId(req);
      const result = await this.docsService.uploadDocument(orgId, req.file, req.body);
      res.status(result.isDuplicate ? 200 : 202).json(result);
    } catch (error) {
      next(error);
    }
  };

  public getStatus = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = this.resolveOrgId(req);
      const id = typeof req.params.id === 'string' ? req.params.id : undefined;
      if (!id) throw AppError.badRequest('Missing document id');

      const result = await this.docsService.getDocumentStatus(orgId, id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public replay = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = this.resolveOrgId(req);
      const id = typeof req.params.id === 'string' ? req.params.id : undefined;
      if (!id) throw AppError.badRequest('Missing document id');

      const result = await this.docsService.replayJob(orgId, id);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };

  public list = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const orgId = this.resolveOrgId(req);
      const result = await this.docsService.listDocuments(orgId);
      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  };
}
