import { Request, Response, NextFunction } from 'express';
import {
  getRateLimiter,
  AppError,
  getPool,
  getRedisClient,
  logger,
  getMetricsService,
} from '@dewey/shared';

export function rateLimiterMiddleware() {
  const rateLimiter = getRateLimiter();

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const tenant = req.tenant;
      if (!tenant) {
        return next();
      }

      // Limit key: per API key if available, otherwise per org
      const identifier = tenant.keyId ? `key:${tenant.keyId}` : `org:${tenant.orgId}`;

      // Look up rate_limit_rpm from org's plan (cached for 60s in Redis)
      let rateLimitRpm = 60;
      const cacheKey = `dewey:org_limit:${tenant.orgId}`;

      try {
        const redis = getRedisClient();
        if (redis.status === 'wait') {
          await redis.connect();
        }
        const cachedLimit = await redis.get(cacheKey);
        if (cachedLimit) {
          rateLimitRpm = parseInt(cachedLimit, 10) || 60;
        } else {
          const pool = getPool();
          const orgRes = await pool.query<{ rate_limit_rpm: number }>(
            'SELECT rate_limit_rpm FROM organizations WHERE id = $1',
            [tenant.orgId],
          );
          if (orgRes.rows.length > 0 && orgRes.rows[0]?.rate_limit_rpm) {
            rateLimitRpm = orgRes.rows[0].rate_limit_rpm;
            await redis.set(cacheKey, rateLimitRpm.toString(), 'EX', 60);
          }
        }
      } catch (err) {
        logger.warn({ err }, 'Failed to fetch org rate limit, using default limit');
      }

      // Check rate limit via Token Bucket Lua script
      const result = await rateLimiter.consume(identifier, rateLimitRpm, rateLimitRpm / 60.0);

      // Set standard RateLimit headers
      res.setHeader('RateLimit-Limit', result.limit.toString());
      res.setHeader('RateLimit-Remaining', result.remaining.toString());
      res.setHeader('RateLimit-Reset', result.reset.toString());

      if (!result.allowed) {
        getMetricsService().recordRateLimitRejection('standard', tenant.orgId);
        res.setHeader('Retry-After', result.retryAfter.toString());
        throw AppError.tooManyRequests(
          `Rate limit exceeded. Maximum ${result.limit} requests per minute allowed. Please wait ${result.retryAfter}s.`,
          { retryAfter: result.retryAfter, limit: result.limit },
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
