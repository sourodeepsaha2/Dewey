import { Request, Response, NextFunction } from 'express';
import { AppError } from '@dewey/shared';

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH']);

export interface ContentTypeGuardOptions {
  allowedTypes?: string[];
  excludedPaths?: string[];
}

const DEFAULT_ALLOWED_TYPES = ['application/json', 'multipart/form-data'];

/**
 * Rejects mutation requests carrying a body whose Content-Type is not in the
 * allowed list with HTTP 415 Unsupported Media Type.
 */
export function createContentTypeGuard(options: ContentTypeGuardOptions = {}) {
  const allowedTypes = (options.allowedTypes ?? DEFAULT_ALLOWED_TYPES).map(t => t.toLowerCase());
  const excludedPaths = options.excludedPaths ?? ['/billing/webhook'];

  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!MUTATION_METHODS.has(req.method.toUpperCase())) {
      next();
      return;
    }

    if (excludedPaths.some(prefix => req.path.includes(prefix))) {
      next();
      return;
    }

    const contentLengthHeader = req.headers['content-length'];
    const hasBody =
      (contentLengthHeader !== undefined && parseInt(contentLengthHeader, 10) > 0) ||
      req.headers['transfer-encoding'] !== undefined;

    if (!hasBody) {
      next();
      return;
    }

    const rawContentType = (req.headers['content-type'] ?? '').toLowerCase();
    const mimeType = (rawContentType.split(';')[0] ?? '').trim();

    if (!allowedTypes.includes(mimeType)) {
      next(
        new AppError({
          message: `Unsupported Content-Type '${mimeType || 'none'}'. Expected one of: ${allowedTypes.join(', ')}`,
          statusCode: 415,
          code: 'BAD_REQUEST',
        }),
      );
      return;
    }

    next();
  };
}

export const contentTypeGuard = createContentTypeGuard();
