import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, AppError } from '@dewey/shared';

export function jwtAuthMiddleware(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw AppError.unauthorized('Missing or malformed Authorization header');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw AppError.unauthorized('Missing Bearer token');
  }

  const payload = verifyAccessToken(token);

  req.user = {
    id: payload.sub,
    email: payload.email,
    orgId: payload.orgId,
    role: payload.role,
  };

  req.tenant = {
    orgId: payload.orgId,
    userId: payload.sub,
    role: payload.role,
    authType: 'jwt',
  };

  // If path contains :orgId, verify tenant context matches
  const pathOrgId = req.params?.orgId;
  if (pathOrgId && pathOrgId !== payload.orgId) {
    throw AppError.forbidden('Forbidden: Token does not grant access to this organization');
  }

  next();
}
