import type { PoolClient } from 'pg';
import { withTenant } from '../db/withTenant';
import { calculateCostCents } from '../pricing/pricingTable';
import { AppError } from '../errors/AppError';
import { logger } from '../logging/logger';

export type TenantExecutor = <T>(
  orgId: string,
  fn: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export interface RecordUsageInput {
  orgId: string;
  userId?: string | null;
  apiKeyId?: string | null;
  eventType: 'chat' | 'embedding' | 'semantic_cache';
  model: string;
  promptTokens: number;
  completionTokens: number;
  cacheHit?: boolean;
}

export interface DailyUsageRecord {
  date: string;
  totalRequests: number;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costCents: number;
  costUsd: number;
  cacheHits: number;
}

export interface UsageSummary {
  orgId: string;
  plan: string;
  monthlyQuota: number;
  usedTokensThisMonth: number;
  remainingTokensThisMonth: number;
  totalCostThisMonthCents: number;
  dailyUsage: DailyUsageRecord[];
}

export class UsageService {
  constructor(private readonly tenantExecutor: TenantExecutor = withTenant) {}

  async recordUsage(input: RecordUsageInput): Promise<void> {
    const totalTokens = input.promptTokens + input.completionTokens;
    const costCents = calculateCostCents(input.model, input.promptTokens, input.completionTokens);

    try {
      await this.tenantExecutor(input.orgId, async client => {
        await client.query(
          `INSERT INTO usage_events (
            org_id, user_id, api_key_id, event_type, model,
            prompt_tokens, completion_tokens, total_tokens, cost_cents, cache_hit
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
          [
            input.orgId,
            input.userId ?? null,
            input.apiKeyId ?? null,
            input.eventType,
            input.model,
            input.promptTokens,
            input.completionTokens,
            totalTokens,
            costCents,
            input.cacheHit ?? false,
          ],
        );
      });
    } catch (err) {
      logger.error({ err, orgId: input.orgId }, 'Failed to record usage event');
    }
  }

  async checkMonthlyQuota(orgId: string): Promise<{ usedTokens: number; quota: number }> {
    return this.tenantExecutor(orgId, async client => {
      // 1. Get organization quota and plan
      const orgRes = await client.query(
        `SELECT plan, monthly_token_quota, rate_limit_rpm FROM organizations WHERE id = $1`,
        [orgId],
      );

      if (orgRes.rows.length === 0) {
        throw AppError.notFound('Organization not found');
      }

      const quota = parseInt(orgRes.rows[0].monthly_token_quota, 10) || 100000;

      // 2. Sum current month total tokens
      const usageRes = await client.query(
        `SELECT COALESCE(SUM(total_tokens), 0)::bigint AS used_tokens
         FROM usage_events
         WHERE created_at >= date_trunc('month', NOW())`,
      );

      const usedTokens = parseInt(usageRes.rows[0].used_tokens, 10) || 0;

      if (usedTokens >= quota) {
        throw AppError.paymentRequired(
          `Monthly token quota of ${quota.toLocaleString()} tokens exceeded for organization plan. Upgrade your plan to continue.`,
          { usedTokens, quota, plan: orgRes.rows[0].plan },
        );
      }

      return { usedTokens, quota };
    });
  }

  async getUsageSummary(orgId: string): Promise<UsageSummary> {
    return this.tenantExecutor(orgId, async client => {
      const orgRes = await client.query(
        `SELECT plan, monthly_token_quota FROM organizations WHERE id = $1`,
        [orgId],
      );

      const plan = orgRes.rows[0]?.plan ?? 'starter';
      const monthlyQuota = parseInt(orgRes.rows[0]?.monthly_token_quota, 10) || 100000;

      // Current month summary
      const monthRes = await client.query(
        `SELECT
           COALESCE(SUM(total_tokens), 0)::bigint AS used_tokens,
           COALESCE(SUM(cost_cents), 0)::numeric AS total_cost_cents
         FROM usage_events
         WHERE created_at >= date_trunc('month', NOW())`,
      );

      const usedTokensThisMonth = parseInt(monthRes.rows[0].used_tokens, 10) || 0;
      const totalCostThisMonthCents = parseFloat(monthRes.rows[0].total_cost_cents) || 0;

      // Daily aggregates (last 30 days)
      const dailyRes = await client.query(
        `SELECT
           TO_CHAR(date_trunc('day', created_at), 'YYYY-MM-DD') AS date,
           COUNT(*)::int AS total_requests,
           COALESCE(SUM(prompt_tokens), 0)::int AS prompt_tokens,
           COALESCE(SUM(completion_tokens), 0)::int AS completion_tokens,
           COALESCE(SUM(total_tokens), 0)::int AS total_tokens,
           COALESCE(SUM(cost_cents), 0)::numeric AS cost_cents,
           COALESCE(COUNT(*) FILTER (WHERE cache_hit = true), 0)::int AS cache_hits
         FROM usage_events
         WHERE created_at >= NOW() - INTERVAL '30 days'
         GROUP BY date_trunc('day', created_at)
         ORDER BY date_trunc('day', created_at) ASC`,
      );

      const dailyUsage: DailyUsageRecord[] = dailyRes.rows.map(r => ({
        date: r.date,
        totalRequests: r.total_requests,
        promptTokens: r.prompt_tokens,
        completionTokens: r.completion_tokens,
        totalTokens: r.total_tokens,
        costCents: parseFloat(r.cost_cents) || 0,
        costUsd: Math.round(((parseFloat(r.cost_cents) || 0) / 100) * 10000) / 10000,
        cacheHits: r.cache_hits,
      }));

      return {
        orgId,
        plan,
        monthlyQuota,
        usedTokensThisMonth,
        remainingTokensThisMonth: Math.max(0, monthlyQuota - usedTokensThisMonth),
        totalCostThisMonthCents,
        dailyUsage,
      };
    });
  }
}

let defaultUsageService: UsageService | null = null;

export function getUsageService(): UsageService {
  if (!defaultUsageService) {
    defaultUsageService = new UsageService();
  }
  return defaultUsageService;
}
