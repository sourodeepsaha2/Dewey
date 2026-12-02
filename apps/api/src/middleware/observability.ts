import { Request, Response, NextFunction } from 'express';
import { getMetricsService, getShutdownManager } from '@dewey/shared';

export function observabilityMiddleware(req: Request, res: Response, next: NextFunction): void {
  const shutdownManager = getShutdownManager();
  shutdownManager.incrementActiveRequests();

  const startTime = process.hrtime();
  let decremented = false;

  const decrementOnce = () => {
    if (!decremented) {
      decremented = true;
      shutdownManager.decrementActiveRequests();
    }
  };

  res.on('finish', () => {
    decrementOnce();
    const diff = process.hrtime(startTime);
    const durationSeconds = diff[0] + diff[1] / 1e9;

    const route = req.baseUrl ? `${req.baseUrl}${req.path}` : req.path || '/';
    getMetricsService().recordHttpRequest(req.method, route, res.statusCode, durationSeconds);
  });

  res.on('close', () => {
    decrementOnce();
  });

  next();
}
