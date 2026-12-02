import { RateLimiter, RateLimitResult } from './types';
import { getRedisClient } from '../redis/client';
import { logger } from '../logging/logger';

const TOKEN_BUCKET_LUA = `
local key = KEYS[1]
local capacity = tonumber(ARGV[1])
local refill_rate_per_ms = tonumber(ARGV[2])
local requested = tonumber(ARGV[3])
local now = tonumber(ARGV[4])

local data = redis.call('HMGET', key, 'tokens', 'last_updated')
local tokens = tonumber(data[1])
local last_updated = tonumber(data[2])

if not tokens or not last_updated then
  tokens = capacity
  last_updated = now
else
  local elapsed = math.max(0, now - last_updated)
  tokens = math.min(capacity, tokens + (elapsed * refill_rate_per_ms))
  last_updated = now
end

local allowed = 0
local retry_after = 0

if tokens >= requested then
  allowed = 1
  tokens = tokens - requested
  redis.call('HMSET', key, 'tokens', tokens, 'last_updated', last_updated)
  local ttl_seconds = math.ceil(capacity / (refill_rate_per_ms * 1000)) + 60
  redis.call('EXPIRE', key, ttl_seconds)
else
  allowed = 0
  local missing = requested - tokens
  retry_after = math.ceil(missing / (refill_rate_per_ms * 1000))
  if retry_after < 1 then retry_after = 1 end
  redis.call('HMSET', key, 'tokens', tokens, 'last_updated', last_updated)
end

local reset_seconds = math.ceil((capacity - tokens) / (refill_rate_per_ms * 1000))
if reset_seconds < 0 then reset_seconds = 0 end

return { allowed, math.floor(tokens), retry_after, reset_seconds }
`;

interface MemoryBucket {
  tokens: number;
  lastUpdated: number;
}

export class RedisTokenBucketRateLimiter implements RateLimiter {
  private memoryBuckets: Map<string, MemoryBucket> = new Map();

  async consume(
    key: string,
    capacity: number,
    refillRatePerSec = capacity / 60,
    cost = 1,
  ): Promise<RateLimitResult> {
    const redisKey = `dewey:ratelimit:${key}`;
    const refillRatePerMs = refillRatePerSec / 1000.0;
    const now = Date.now();

    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }

      const res = (await redis.eval(
        TOKEN_BUCKET_LUA,
        1,
        redisKey,
        capacity,
        refillRatePerMs,
        cost,
        now,
      )) as [number, number, number, number];

      return {
        allowed: res[0] === 1,
        limit: capacity,
        remaining: Math.max(0, res[1]),
        retryAfter: res[2],
        reset: res[3],
      };
    } catch (err) {
      logger.warn(
        { err, key: redisKey },
        'Redis rate limit eval failed, using in-memory token bucket fallback',
      );
      return this.consumeMemory(key, capacity, refillRatePerMs, cost, now);
    }
  }

  private consumeMemory(
    key: string,
    capacity: number,
    refillRatePerMs: number,
    cost: number,
    now: number,
  ): RateLimitResult {
    let bucket = this.memoryBuckets.get(key);
    if (!bucket) {
      bucket = { tokens: capacity, lastUpdated: now };
      this.memoryBuckets.set(key, bucket);
    } else {
      const elapsed = Math.max(0, now - bucket.lastUpdated);
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillRatePerMs);
      bucket.lastUpdated = now;
    }

    if (bucket.tokens >= cost) {
      bucket.tokens -= cost;
      const reset = Math.ceil((capacity - bucket.tokens) / (refillRatePerMs * 1000));
      return {
        allowed: true,
        limit: capacity,
        remaining: Math.floor(bucket.tokens),
        retryAfter: 0,
        reset: Math.max(0, reset),
      };
    } else {
      const missing = cost - bucket.tokens;
      const retryAfter = Math.max(1, Math.ceil(missing / (refillRatePerMs * 1000)));
      const reset = Math.ceil((capacity - bucket.tokens) / (refillRatePerMs * 1000));
      return {
        allowed: false,
        limit: capacity,
        remaining: Math.floor(bucket.tokens),
        retryAfter,
        reset: Math.max(0, reset),
      };
    }
  }

  async reset(key: string): Promise<void> {
    const redisKey = `dewey:ratelimit:${key}`;
    this.memoryBuckets.delete(key);
    try {
      const redis = getRedisClient();
      if (redis.status === 'wait') {
        await redis.connect();
      }
      await redis.del(redisKey);
    } catch (err) {
      logger.warn({ err, key: redisKey }, 'Failed to reset redis rate limit key');
    }
  }

  clearMemory(): void {
    this.memoryBuckets.clear();
  }
}

let defaultRateLimiter: RedisTokenBucketRateLimiter | null = null;

export function getRateLimiter(): RedisTokenBucketRateLimiter {
  if (!defaultRateLimiter) {
    defaultRateLimiter = new RedisTokenBucketRateLimiter();
  }
  return defaultRateLimiter;
}
