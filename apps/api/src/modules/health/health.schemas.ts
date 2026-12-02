import { z } from 'zod';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  timestamp: z.string(),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const readyResponseSchema = z.object({
  status: z.enum(['ready', 'unhealthy']),
  checks: z.object({
    postgres: z.enum(['ok', 'down']),
    redis: z.enum(['ok', 'down']),
  }),
  timestamp: z.string(),
});

export type ReadyResponse = z.infer<typeof readyResponseSchema>;
