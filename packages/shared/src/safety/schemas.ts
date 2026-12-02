import { z } from 'zod';

export const MAX_QUESTION_LENGTH = 2000;
export const MAX_CONTEXT_SIZE_CHARS = 24000;

/**
 * Validates chat input question length
 */
export const questionInputSchema = z
  .string()
  .min(1, 'Question cannot be empty')
  .max(
    MAX_QUESTION_LENGTH,
    `Question exceeds maximum allowed length of ${MAX_QUESTION_LENGTH} characters`,
  );

/**
 * Validates citation structure in output
 */
export const citationOutputSchema = z.object({
  sourceNumber: z.number().int().min(1),
  documentId: z.string().uuid(),
  documentTitle: z.string().min(1),
  page: z.number().int().nullable().optional(),
  chunkId: z.string().min(1),
});

/**
 * Validates final structured citation payload
 */
export const chatCitationEventSchema = z.object({
  sessionId: z.string().uuid(),
  citations: z.array(citationOutputSchema),
  cacheHit: z.boolean().optional(),
  score: z.number().optional(),
});

/**
 * Validates streaming token event
 */
export const chatTokenEventSchema = z.object({
  token: z.string(),
});

export type CitationOutput = z.infer<typeof citationOutputSchema>;
export type ChatCitationEvent = z.infer<typeof chatCitationEventSchema>;
