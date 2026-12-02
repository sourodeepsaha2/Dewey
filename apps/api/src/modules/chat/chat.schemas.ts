import { z } from 'zod';
import { MAX_QUESTION_LENGTH } from '@dewey/shared';

export const chatRequestSchema = z.object({
  message: z
    .string()
    .min(1, 'Message cannot be empty')
    .max(
      MAX_QUESTION_LENGTH,
      `Question exceeds maximum allowed length of ${MAX_QUESTION_LENGTH} characters`,
    ),
  sessionId: z.string().uuid().optional(),
  topK: z.number().int().min(1).max(50).optional().default(5),
  rrfK: z.number().int().min(1).max(200).optional().default(60),
  filter: z.record(z.unknown()).optional(),
  reranker: z.enum(['noop', 'cross-encoder', 'llm']).optional().default('noop'),
});

export type ChatRequest = z.infer<typeof chatRequestSchema>;
export type ChatInput = z.input<typeof chatRequestSchema>;
