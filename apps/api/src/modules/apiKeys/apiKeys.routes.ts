import { Router } from 'express';
import { ApiKeysController } from './apiKeys.controller';
import { jwtAuthMiddleware } from '../../middleware/jwtAuth';
import { requirePermission } from '../../middleware/rbac';
import { validateRequest } from '../../middleware/validate';
import { createApiKeyRequestSchema } from './apiKeys.schemas';

export function createApiKeysRouter(
  controller: ApiKeysController = new ApiKeysController(),
): Router {
  const router = Router({ mergeParams: true });

  // All API key administration endpoints require user authentication (JWT)
  router.use(jwtAuthMiddleware);

  router.post(
    '/',
    requirePermission('api_keys:create'),
    validateRequest({ body: createApiKeyRequestSchema }),
    controller.create,
  );

  router.get('/', requirePermission('api_keys:read'), controller.list);

  router.delete('/:keyId', requirePermission('api_keys:delete'), controller.delete);

  return router;
}
