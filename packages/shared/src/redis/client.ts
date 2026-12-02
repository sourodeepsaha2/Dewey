import Redis from 'ioredis';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

let redisClient: Redis | null = null;

export function createRedisClient(): Redis {
  const config = getConfig();

  const redis = config.REDIS_URL
    ? new Redis(config.REDIS_URL, {
        maxRetriesPerRequest: null,
        enableReadyCheck: true,
        lazyConnect: true,
      })
    : new Redis({
        host: config.REDIS_HOST,
        port: config.REDIS_PORT,
        password: config.REDIS_PASSWORD || undefined,
        maxRetriesPerRequest: null,
        enableReadyCheck: true,
        lazyConnect: true,
      });

  redis.on('error', err => {
    logger.warn({ err }, 'Redis connection error');
  });

  return redis;
}

export function getRedisClient(): Redis {
  if (!redisClient) {
    redisClient = createRedisClient();
  }
  return redisClient;
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    await redisClient.quit().catch(() => redisClient?.disconnect());
    redisClient = null;
  }
}

export async function checkRedis(client: Redis = getRedisClient()): Promise<boolean> {
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const pong = await client.ping();
    return pong === 'PONG';
  } catch (err) {
    logger.warn({ err }, 'Redis health check failed');
    return false;
  }
}
