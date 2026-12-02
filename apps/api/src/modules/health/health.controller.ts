import { Request, Response, NextFunction } from 'express';
import { HealthService } from './health.service';
import { getMetricsService } from '@dewey/shared';

export class HealthController {
  constructor(private readonly healthService: HealthService = new HealthService()) {}

  public health = (_req: Request, res: Response): void => {
    const liveness = this.healthService.getLiveness();
    res.status(200).json(liveness);
  };

  public ready = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { isReady, response } = await this.healthService.getReadiness();
      res.status(isReady ? 200 : 503).json(response);
    } catch (error) {
      next(error);
    }
  };

  public metrics = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const metricsService = getMetricsService();
      res.setHeader('Content-Type', metricsService.getContentType());
      const data = await metricsService.getMetrics();
      res.status(200).send(data);
    } catch (error) {
      next(error);
    }
  };
}
