import { Router } from 'express';
import { AuthController } from './auth.controller';
import { validateRequest } from '../../middleware/validate';
import { registerRequestSchema, loginRequestSchema, refreshRequestSchema } from './auth.schemas';

export function createAuthRouter(controller: AuthController = new AuthController()): Router {
  const router = Router();

  router.post('/register', validateRequest({ body: registerRequestSchema }), controller.register);

  router.post('/login', validateRequest({ body: loginRequestSchema }), controller.login);

  router.post('/refresh', validateRequest({ body: refreshRequestSchema }), controller.refresh);

  return router;
}
