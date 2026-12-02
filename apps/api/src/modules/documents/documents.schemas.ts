import { z } from 'zod';

export const createDocumentRequestSchema = z.object({
  title: z.string().min(1, 'Title is required').max(255).optional(),
  url: z.string().url('Invalid URL format').optional(),
  content: z.string().optional(),
});

export type CreateDocumentRequest = z.infer<typeof createDocumentRequestSchema>;

export const createDocumentResponseSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  title: z.string(),
  status: z.string(),
  isDuplicate: z.boolean(),
  jobId: z.string().uuid().optional(),
});

export type CreateDocumentResponse = z.infer<typeof createDocumentResponseSchema>;

export const documentStatusResponseSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  title: z.string(),
  status: z.string(),
  stage: z.string(),
  progress: z.number(),
  errorMessage: z.string().nullable().optional(),
  contentHash: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type DocumentStatusResponse = z.infer<typeof documentStatusResponseSchema>;
