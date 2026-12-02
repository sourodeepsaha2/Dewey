import { RedisTokenBucketRateLimiter } from './tokenBucket';
import { closeRedis } from '../redis/client';

describe('RedisTokenBucketRateLimiter', () => {
  let limiter: RedisTokenBucketRateLimiter;
  const testKey = 'test-key-1';

  beforeEach(async () => {
    limiter = new RedisTokenBucketRateLimiter();
    limiter.clearMemory();
    await limiter.reset(testKey).catch(() => {});
  });

  afterAll(async () => {
    await closeRedis().catch(() => {});
  });

  it('allows requests up to bucket capacity', async () => {
    const capacity = 5;
    for (let i = 0; i < capacity; i++) {
      const result = await limiter.consume(testKey, capacity, capacity / 60);
      expect(result.allowed).toBe(true);
      expect(result.limit).toBe(capacity);
      expect(result.remaining).toBe(capacity - 1 - i);
    }

    // Next request should be blocked
    const blocked = await limiter.consume(testKey, capacity, capacity / 60);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it('handles concurrent requests atomically and depletes bucket correctly', async () => {
    const capacity = 10;
    // Launch 15 concurrent requests
    const promises = Array.from({ length: 15 }, () =>
      limiter.consume(testKey, capacity, capacity / 60),
    );
    const results = await Promise.all(promises);

    const allowedCount = results.filter(r => r.allowed).length;
    const blockedCount = results.filter(r => !r.allowed).length;

    expect(allowedCount).toBe(10);
    expect(blockedCount).toBe(5);

    for (const b of results.filter(r => !r.allowed)) {
      expect(b.retryAfter).toBeGreaterThan(0);
      expect(b.reset).toBeGreaterThan(0);
    }
  });

  it('refills tokens over time', async () => {
    // 10 tokens per second (high refill rate for fast testing)
    const capacity = 2;
    const refillRatePerSec = 10;

    await limiter.consume(testKey, capacity, refillRatePerSec);
    await limiter.consume(testKey, capacity, refillRatePerSec);

    const blocked = await limiter.consume(testKey, capacity, refillRatePerSec);
    expect(blocked.allowed).toBe(false);

    // Wait 250ms -> should refill ~2.5 tokens
    await new Promise(r => setTimeout(r, 250));

    const allowedAgain = await limiter.consume(testKey, capacity, refillRatePerSec);
    expect(allowedAgain.allowed).toBe(true);
  });
});
