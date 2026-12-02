import { z } from 'zod';
import { API_KEY_SCOPES } from '@dewey/shared';

export const createApiKeyRequestSchema = z.object({
  name: z.string().min(1, 'Name is required').max(100),
  scopes: z.array(z.enum(API_KEY_SCOPES)).min(1, 'At least one scope is required'),
  expiresAt: z.string().datetime().optional(),
});

export type CreateApiKeyRequest = z.infer<typeof createApiKeyRequestSchema>;

export const createApiKeyResponseSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  name: z.string(),
  prefix: z.string(),
  rawKey: z.string(), // Only revealed ONCE upon creation!
  scopes: z.array(z.enum(API_KEY_SCOPES)),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
});

export type CreateApiKeyResponse = z.infer<typeof createApiKeyResponseSchema>;

export const apiKeyItemSchema = z.object({
  id: z.string().uuid(),
  orgId: z.string().uuid(),
  name: z.string(),
  prefix: z.string(),
  scopes: z.array(z.enum(API_KEY_SCOPES)),
  expiresAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
  createdAt: z.string(),
});

export type ApiKeyItem = z.infer<typeof apiKeyItemSchema>;

export const listApiKeysResponseSchema = z.array(apiKeyItemSchema);
export type ListApiKeysResponse = z.infer<typeof listApiKeysResponseSchema>;
