import { Request, Response, NextFunction } from 'express';

export interface SecurityMiddlewareOptions {
  allowedOrigins?: string[];
  enableHsts?: boolean;
}

const DEFAULT_ALLOWED_HEADERS = [
  'Authorization',
  'Content-Type',
  'X-API-Key',
  'X-Request-Id',
  'Stripe-Signature',
].join(', ');

const DEFAULT_EXPOSED_HEADERS = [
  'X-Request-Id',
  'Retry-After',
  'RateLimit-Limit',
  'RateLimit-Remaining',
  'RateLimit-Reset',
].join(', ');

const DEFAULT_ALLOWED_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';

export function createSecurityHeadersMiddleware(options: SecurityMiddlewareOptions = {}) {
  const allowedOrigins = options.allowedOrigins ??
    (process.env.CORS_ALLOWED_ORIGINS
      ? process.env.CORS_ALLOWED_ORIGINS.split(',')
          .map(o => o.trim())
          .filter(Boolean)
      : ['*']);

  const enableHsts = options.enableHsts ?? process.env.NODE_ENV === 'production';

  return (req: Request, res: Response, next: NextFunction): void => {
    // Hardened HTTP security headers
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    if (enableHsts) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // CORS handling
    const origin = req.headers.origin;
    if (origin) {
      const allowAll = allowedOrigins.includes('*');
      if (allowAll || allowedOrigins.includes(origin)) {
        res.setHeader('Access-Control-Allow-Origin', allowAll ? '*' : origin);
        if (!allowAll) {
          res.setHeader('Vary', 'Origin');
        }
        res.setHeader('Access-Control-Allow-Methods', DEFAULT_ALLOWED_METHODS);
        res.setHeader('Access-Control-Allow-Headers', DEFAULT_ALLOWED_HEADERS);
        res.setHeader('Access-Control-Expose-Headers', DEFAULT_EXPOSED_HEADERS);
        res.setHeader('Access-Control-Max-Age', '600');
      }
    }

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export const securityHeadersMiddleware = createSecurityHeadersMiddleware();
