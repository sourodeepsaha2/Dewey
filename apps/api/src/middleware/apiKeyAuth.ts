import { Request, Response, NextFunction } from 'express';
import {
  extractApiKeyPrefix,
  hashApiKey,
  timingSafeEqualHashes,
  ApiKeyScope,
  AppError,
  getPool,
  logger,
} from '@dewey/shared';
import { rateLimiterMiddleware } from './rateLimiter';

interface AuthenticatedApiKeyRow {
  id: string;
  org_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  scopes: ApiKeyScope[];
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export function apiKeyAuthMiddleware(requiredScope?: ApiKeyScope) {
  const rateLimiter = rateLimiterMiddleware();
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      // 1. Extract raw API key from Authorization header or X-API-Key header
      let rawKey: string | undefined;

      const authHeader = req.headers.authorization;
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const tokenCandidate = authHeader.slice(7).trim();
        if (tokenCandidate.startsWith('rag_live_')) {
          rawKey = tokenCandidate;
        }
      }

      if (!rawKey && typeof req.headers['x-api-key'] === 'string') {
        rawKey = req.headers['x-api-key'].trim();
      }

      if (!rawKey) {
        throw AppError.unauthorized('Missing API key in Authorization or X-API-Key header');
      }

      // 2. Validate format and extract prefix
      const prefix = extractApiKeyPrefix(rawKey);
      if (!prefix) {
        throw AppError.unauthorized('Invalid API key format');
      }

      // 3. Look up by prefix using the authenticate_api_key SQL function
      const pool = getPool();
      const queryResult = await pool.query<AuthenticatedApiKeyRow>(
        'SELECT id, org_id, name, prefix, key_hash, scopes, expires_at, revoked_at, created_at FROM authenticate_api_key($1)',
        [prefix],
      );

      if (queryResult.rows.length === 0) {
        throw AppError.unauthorized('Invalid or revoked API key');
      }

      // 4. Compare candidate hash with stored key_hash using timing-safe compare
      const candidateHash = hashApiKey(rawKey);
      const matchedKey = queryResult.rows.find(row =>
        timingSafeEqualHashes(row.key_hash, candidateHash),
      );

      if (!matchedKey) {
        throw AppError.unauthorized('Invalid or revoked API key');
      }

      // 5. Verify optional path orgId matching if present
      const pathOrgId = req.params?.orgId;
      if (pathOrgId && pathOrgId !== matchedKey.org_id) {
        throw AppError.forbidden('Forbidden: API key does not belong to this organization');
      }

      // 6. Check required scopes
      if (requiredScope && !matchedKey.scopes.includes(requiredScope)) {
        throw AppError.forbidden(`Forbidden: API key lacks required scope '${requiredScope}'`);
      }

      // 7. Set tenant context for the request
      req.tenant = {
        orgId: matchedKey.org_id,
        keyId: matchedKey.id,
        scopes: matchedKey.scopes,
        authType: 'api_key',
      };

      // 8. Update last_used_at asynchronously (non-blocking)
      const keyId = matchedKey.id;
      setImmediate(() => {
        pool.query('UPDATE api_keys SET last_used_at = NOW() WHERE id = $1', [keyId]).catch(err => {
          logger.warn(
            { err: err.message, keyId },
            'Asynchronous API key last_used_at update failed',
          );
        });
      });

      // 9. Enforce Token-Bucket Rate Limiter per API Key based on Org's Plan
      await rateLimiter(req, res, next);
    } catch (error) {
      next(error);
    }
  };
}
