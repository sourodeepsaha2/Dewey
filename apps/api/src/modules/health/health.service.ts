import { IHealthRepository, HealthRepository } from './health.repository';
import { HealthResponse, ReadyResponse } from './health.schemas';
import { getShutdownManager } from '@dewey/shared';

export class HealthService {
  constructor(private readonly healthRepo: IHealthRepository = new HealthRepository()) {}

  public getLiveness(): HealthResponse {
    return {
      status: 'ok',
      timestamp: new Date().toISOString(),
    };
  }

  public async getReadiness(): Promise<{ isReady: boolean; response: ReadyResponse }> {
    const isShuttingDown = getShutdownManager().isShutdownInitiated();
    if (isShuttingDown) {
      return {
        isReady: false,
        response: {
          status: 'unhealthy',
          checks: {
            postgres: 'down',
            redis: 'down',
          },
          timestamp: new Date().toISOString(),
        },
      };
    }

    const [isPostgresOk, isRedisOk] = await Promise.all([
      this.healthRepo.checkPostgres(),
      this.healthRepo.checkRedis(),
    ]);

    const isReady = isPostgresOk && isRedisOk;

    const response: ReadyResponse = {
      status: isReady ? 'ready' : 'unhealthy',
      checks: {
        postgres: isPostgresOk ? 'ok' : 'down',
        redis: isRedisOk ? 'ok' : 'down',
      },
      timestamp: new Date().toISOString(),
    };

    return { isReady, response };
  }
}
