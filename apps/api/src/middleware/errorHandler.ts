import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, logger, captureExceptionWithTenant } from '@dewey/shared';

interface BodyParserError extends SyntaxError {
  status?: number;
  type?: string;
}

export function centralErrorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const reqId = String(req.id || (req.headers['x-request-id'] as string) || 'unknown');
  const rawOrgHeader = req.headers['x-org-id'];
  const orgHeader = Array.isArray(rawOrgHeader) ? rawOrgHeader[0] : rawOrgHeader;
  const orgId =
    (req as { orgId?: string }).orgId ||
    (req as { user?: { orgId?: string } }).user?.orgId ||
    (typeof req.params?.orgId === 'string' ? req.params.orgId : undefined) ||
    orgHeader ||
    undefined;
  const userId =
    (req as { user?: { userId?: string; id?: string } }).user?.userId ||
    (req as { user?: { userId?: string; id?: string } }).user?.id ||
    undefined;

  // 1. Handled AppError
  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error(
        { reqId, err: err.message, code: err.code, stack: err.stack },
        'Operational server error',
      );
      captureExceptionWithTenant(err, {
        orgId,
        userId,
        reqId,
        tags: {
          code: err.code,
          method: req.method,
          statusCode: String(err.statusCode),
        },
      });
    } else {
      logger.warn({ reqId, err: err.message, code: err.code }, 'Client request error');
    }
    res.status(err.statusCode).json(err.toJSON());
    return;
  }

  // 2. Zod Validation Error
  if (err instanceof ZodError) {
    logger.warn({ reqId, issues: err.issues }, 'Schema validation error');
    res.status(422).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues,
      },
    });
    return;
  }

  // 3. Malformed JSON Body Error
  const bodyErr = err as BodyParserError;
  if (
    bodyErr.type === 'entity.parse.failed' ||
    (bodyErr instanceof SyntaxError && bodyErr.status === 400)
  ) {
    logger.warn({ reqId, err: err.message }, 'Malformed JSON body');
    res.status(400).json({
      error: {
        code: 'BAD_REQUEST',
        message: 'Malformed JSON payload in request body',
      },
    });
    return;
  }

  // 4. Unhandled / Unexpected Server Error
  logger.error(
    {
      reqId,
      err: err.message,
      stack: err.stack,
    },
    'Unhandled server exception',
  );

  captureExceptionWithTenant(err, {
    orgId,
    userId,
    reqId,
    tags: {
      method: req.method,
      statusCode: '500',
    },
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Internal server error',
    },
  });
}
