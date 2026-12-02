import { Router } from 'express';
import { ChatController } from './chat.controller';
import { dualAuthMiddleware } from '../../middleware/dualAuth';

export function createChatRouter(controller: ChatController = new ChatController()): Router {
  const router = Router({ mergeParams: true });

  router.post('/', dualAuthMiddleware('chat:read'), controller.streamChat);

  return router;
}
