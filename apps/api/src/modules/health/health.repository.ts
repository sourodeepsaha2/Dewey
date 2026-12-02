import { checkPostgres, checkRedis } from '@dewey/shared';

export interface IHealthRepository {
  checkPostgres(): Promise<boolean>;
  checkRedis(): Promise<boolean>;
}

export class HealthRepository implements IHealthRepository {
  public async checkPostgres(): Promise<boolean> {
    return checkPostgres();
  }

  public async checkRedis(): Promise<boolean> {
    return checkRedis();
  }
}
