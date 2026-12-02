import { Request, Response, NextFunction } from 'express';
import { BillingService } from './billing.service';
import { createCheckoutSessionSchema } from './billing.schemas';
import { AppError } from '@dewey/shared';

export class BillingController {
  constructor(private readonly billingService = new BillingService()) {}

  createCheckout = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenant = req.tenant;
      if (!tenant || !tenant.orgId) {
        throw AppError.unauthorized('Authentication context required');
      }

      if (req.params.orgId && req.params.orgId !== tenant.orgId) {
        throw AppError.forbidden('Authenticated credentials do not match route organization');
      }

      const parseResult = createCheckoutSessionSchema.safeParse(req.body);
      if (!parseResult.success) {
        throw AppError.validation(
          'Invalid checkout session payload',
          parseResult.error.flatten().fieldErrors,
        );
      }

      const session = await this.billingService.createCheckoutSession(
        tenant.orgId,
        parseResult.data,
      );
      res.status(200).json(session);
    } catch (err) {
      next(err);
    }
  };

  handleWebhook = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const signature = req.headers['stripe-signature'] as string | undefined;
      const rawBody =
        (req as { rawBody?: Buffer | string }).rawBody ?? (req.body as Buffer | string);

      const result = await this.billingService.handleWebhook(rawBody, signature);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };
}
