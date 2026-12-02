import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { getConfig } from '../config/env';
import { OrgRole } from './rbac';
import { AppError } from '../errors/AppError';

export interface AccessTokenPayload {
  sub: string; // userId
  email: string;
  orgId: string;
  role: OrgRole;
}

export function signAccessToken(payload: AccessTokenPayload, expiresIn = '15m'): string {
  const config = getConfig();
  return jwt.sign(payload, config.JWT_SECRET, {
    expiresIn: expiresIn as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const config = getConfig();
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET, {
      algorithms: ['HS256'],
    }) as AccessTokenPayload;

    if (!decoded.sub || !decoded.orgId || !decoded.role) {
      throw AppError.unauthorized('Invalid access token payload');
    }
    return decoded;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err instanceof jwt.TokenExpiredError) {
      throw AppError.unauthorized('Access token has expired');
    }
    throw AppError.unauthorized('Invalid access token');
  }
}

export function generateRefreshToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashRefreshToken(rawToken);
  return { rawToken, tokenHash };
}

export function hashRefreshToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
