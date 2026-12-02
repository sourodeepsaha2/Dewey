import { Router } from 'express';
import { HealthController } from './health.controller';

export function createHealthRouter(controller: HealthController = new HealthController()): Router {
  const router = Router();

  router.get('/health', controller.health);
  router.get('/ready', controller.ready);
  router.get('/metrics', controller.metrics);

  return router;
}
