import { z } from 'zod';

export const createCheckoutSessionSchema = z.object({
  plan: z.enum(['pro', 'enterprise']),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

export type CreateCheckoutSessionInput = z.infer<typeof createCheckoutSessionSchema>;
