import { Router } from 'express';
import multer from 'multer';
import { DocumentsController } from './documents.controller';
import { dualAuthMiddleware } from '../../middleware/dualAuth';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
});

export function createDocumentsRouter(
  controller: DocumentsController = new DocumentsController(),
): Router {
  const router = Router({ mergeParams: true });

  // POST /v1/documents or POST /v1/orgs/:orgId/documents
  router.post('/', dualAuthMiddleware('docs:write'), upload.single('file'), controller.create);

  // GET /v1/documents or GET /v1/orgs/:orgId/documents
  router.get('/', dualAuthMiddleware('docs:read'), controller.list);

  // GET /v1/documents/:id/status or GET /v1/orgs/:orgId/documents/:id/status
  router.get('/:id/status', dualAuthMiddleware('docs:read'), controller.getStatus);

  // POST /v1/documents/:id/replay or POST /v1/orgs/:orgId/documents/:id/replay
  router.post('/:id/replay', dualAuthMiddleware('docs:write'), controller.replay);

  return router;
}
