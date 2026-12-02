export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfter: number;
  reset: number;
}

export interface RateLimiter {
  consume(
    key: string,
    capacity: number,
    refillRatePerSec?: number,
    cost?: number,
  ): Promise<RateLimitResult>;
  reset(key: string): Promise<void>;
}
