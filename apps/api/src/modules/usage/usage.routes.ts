import { Router } from 'express';
import { UsageController } from './usage.controller';
import { dualAuthMiddleware } from '../../middleware/dualAuth';

export function createUsageRouter(controller = new UsageController()): Router {
  const router = Router({ mergeParams: true });

  router.get('/', dualAuthMiddleware('org:read'), controller.getUsage);

  return router;
}
