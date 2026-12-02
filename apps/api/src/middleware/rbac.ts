import { Request, Response, NextFunction } from 'express';
import { Permission, hasPermission, AppError, ApiKeyScope } from '@dewey/shared';

export function requirePermission(permission: Permission) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    // 1. JWT User Authentication
    if (req.user) {
      if (!hasPermission(req.user.role, permission)) {
        throw AppError.forbidden(
          `Insufficient permissions: role '${req.user.role}' cannot perform '${permission}'`,
        );
      }
      return next();
    }

    // 2. API Key Authentication
    if (req.tenant && req.tenant.authType === 'api_key') {
      const validApiKeyScopes: readonly ApiKeyScope[] = ['chat:read', 'docs:write', 'docs:read'];

      if (validApiKeyScopes.includes(permission as ApiKeyScope)) {
        const hasScope = req.tenant.scopes?.includes(permission as ApiKeyScope);
        if (!hasScope) {
          throw AppError.forbidden(
            `Insufficient permissions: API key lacks required scope '${permission}'`,
          );
        }
        return next();
      }

      throw AppError.forbidden(
        `Action '${permission}' cannot be performed using an API key. User session required.`,
      );
    }

    throw AppError.unauthorized('Authentication required');
  };
}
