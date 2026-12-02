import { Request, Response, NextFunction } from 'express';
import { jwtAuthMiddleware } from './jwtAuth';
import { apiKeyAuthMiddleware } from './apiKeyAuth';
import { requirePermission } from './rbac';
import { Permission, ApiKeyScope } from '@dewey/shared';

/**
 * Dual authentication middleware supporting both JWT user tokens and API keys.
 */
export function dualAuthMiddleware(permission: Permission) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    const hasApiKeyHeader = typeof req.headers['x-api-key'] === 'string';
    const isApiKeyInAuth = authHeader && authHeader.startsWith('Bearer rag_live_');

    if (hasApiKeyHeader || isApiKeyInAuth) {
      // API Key Auth path
      const scope = (
        ['chat:read', 'docs:write', 'docs:read'].includes(permission) ? permission : undefined
      ) as ApiKeyScope | undefined;
      void apiKeyAuthMiddleware(scope)(req, res, next);
      return;
    }

    // JWT Auth path
    jwtAuthMiddleware(req, res, (err?: unknown) => {
      if (err) return next(err);
      requirePermission(permission)(req, res, next);
    });
  };
}
