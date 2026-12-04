import { Router } from 'express';
import { OrgsController } from './orgs.controller';
import { dualAuthMiddleware } from '../../middleware/dualAuth';

export function createOrgsRouter(controller = new OrgsController()): Router {
  const router = Router({ mergeParams: true });

  router.get('/', dualAuthMiddleware('org:read'), controller.getSettings);
  router.patch('/', dualAuthMiddleware('org:update'), controller.updateSettings);

  return router;
}
