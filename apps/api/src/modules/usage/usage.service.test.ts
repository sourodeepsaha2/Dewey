import type { PoolClient } from 'pg';
import { UsageService } from '@dewey/shared';

const mockQuery = jest.fn();
const mockTenantExecutor = async <T>(
  _orgId: string,
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> => {
  const mockClient = { query: mockQuery } as unknown as PoolClient;
  return fn(mockClient);
};

describe('UsageService (Monthly Quota & Daily Aggregates)', () => {
  let usageService: UsageService;
  const orgId = '11111111-2222-3333-4444-555555555555';

  beforeEach(() => {
    usageService = new UsageService(mockTenantExecutor);
    mockQuery.mockReset();
  });

  it('allows chat call when monthly usage is under plan quota', async () => {
    // 1. Return quota = 100,000
    mockQuery.mockResolvedValueOnce({
      rows: [{ plan: 'starter', monthly_token_quota: 100000, rate_limit_rpm: 60 }],
    });
    // 2. Return used tokens = 45,000
    mockQuery.mockResolvedValueOnce({
      rows: [{ used_tokens: '45000' }],
    });

    const result = await usageService.checkMonthlyQuota(orgId);
    expect(result.usedTokens).toBe(45000);
    expect(result.quota).toBe(100000);
  });

  it('blocks call and throws 402 when monthly quota is exceeded', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ plan: 'starter', monthly_token_quota: 50000, rate_limit_rpm: 60 }],
    });
    mockQuery.mockResolvedValueOnce({
      rows: [{ used_tokens: '50001' }],
    });

    await expect(usageService.checkMonthlyQuota(orgId)).rejects.toMatchObject({
      statusCode: 402,
      code: 'PAYMENT_REQUIRED',
    });
  });

  it('calculates daily aggregates and remaining tokens in usage summary', async () => {
    mockQuery.mockResolvedValueOnce({
      rows: [{ plan: 'starter', monthly_token_quota: 100000 }],
    });
    mockQuery.mockResolvedValueOnce({
      rows: [{ used_tokens: '12000', total_cost_cents: '3.450000' }],
    });
    mockQuery.mockResolvedValueOnce({
      rows: [
        {
          date: '2026-11-27',
          total_requests: 3,
          prompt_tokens: 8000,
          completion_tokens: 4000,
          total_tokens: 12000,
          cost_cents: '3.45',
          cache_hits: 1,
        },
      ],
    });

    const summary = await usageService.getUsageSummary(orgId);
    expect(summary.plan).toBe('starter');
    expect(summary.monthlyQuota).toBe(100000);
    expect(summary.usedTokensThisMonth).toBe(12000);
    expect(summary.remainingTokensThisMonth).toBe(88000);
    expect(summary.dailyUsage).toHaveLength(1);
    expect(summary.dailyUsage[0]?.cacheHits).toBe(1);
  });
});
