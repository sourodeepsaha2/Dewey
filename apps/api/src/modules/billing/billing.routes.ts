import { Router } from 'express';
import { BillingController } from './billing.controller';
import { dualAuthMiddleware } from '../../middleware/dualAuth';

export function createBillingRouter(controller = new BillingController()): Router {
  const router = Router({ mergeParams: true });

  // Stripe Checkout Session Creation (Requires org admin/owner)
  router.post('/checkout', dualAuthMiddleware('org:update'), controller.createCheckout);

  // Stripe Webhook Receiver (Public endpoint, signature verified inside service)
  router.post('/webhook', controller.handleWebhook);

  return router;
}
