import pinoHttp from 'pino-http';
import { Request, Response } from 'express';
import { logger, REDACTED_PATHS } from '@dewey/shared';

export const requestLoggerMiddleware = pinoHttp({
  logger,
  genReqId: (req: Request) => req.id || (req.headers['x-request-id'] as string),
  redact: {
    paths: REDACTED_PATHS,
    censor: '[REDACTED]',
  },
  customLogLevel: (_req: Request, res: Response, err?: Error) => {
    if (res.statusCode >= 500 || err) {
      return 'error';
    }
    if (res.statusCode >= 400) {
      return 'warn';
    }
    return 'info';
  },
  customSuccessMessage: (req: Request, res: Response) => {
    return `${req.method} ${req.url} ${res.statusCode}`;
  },
  customErrorMessage: (req: Request, res: Response, err: Error) => {
    return `${req.method} ${req.url} ${res.statusCode} - ${err.message}`;
  },
});
