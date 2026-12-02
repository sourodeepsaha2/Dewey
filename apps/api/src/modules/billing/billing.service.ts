import Stripe from 'stripe';
import { randomUUID } from 'crypto';
import { getConfig, getPool, getRedisClient, AppError, logger } from '@dewey/shared';
import { CreateCheckoutSessionInput } from './billing.schemas';

export interface PlanConfig {
  plan: string;
  monthlyTokens: number;
  rateLimitRpm: number;
  maxDocuments: number;
  priceCents: number;
}

export const PLAN_CONFIGS: Record<string, PlanConfig> = {
  starter: {
    plan: 'starter',
    monthlyTokens: 100_000,
    rateLimitRpm: 60,
    maxDocuments: 100,
    priceCents: 0,
  },
  pro: {
    plan: 'pro',
    monthlyTokens: 2_000_000,
    rateLimitRpm: 300,
    maxDocuments: 1000,
    priceCents: 4900,
  },
  enterprise: {
    plan: 'enterprise',
    monthlyTokens: 50_000_000,
    rateLimitRpm: 1200,
    maxDocuments: 50000,
    priceCents: 49900,
  },
};

export class BillingService {
  private stripeClient: Stripe | null = null;

  private getStripe(): Stripe | null {
    const config = getConfig();
    if (!this.stripeClient && config.STRIPE_SECRET_KEY) {
      this.stripeClient = new Stripe(config.STRIPE_SECRET_KEY, {
        apiVersion: '2026-11-18.endive',
      });
    }
    return this.stripeClient;
  }

  async createCheckoutSession(
    orgId: string,
    input: CreateCheckoutSessionInput,
  ): Promise<{ sessionId: string; checkoutUrl: string }> {
    const planConfig = PLAN_CONFIGS[input.plan];
    if (!planConfig) {
      throw AppError.badRequest(`Invalid plan: ${input.plan}`);
    }

    const stripe = this.getStripe();
    if (stripe) {
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        client_reference_id: orgId,
        metadata: {
          orgId,
          plan: input.plan,
        },
        line_items: [
          {
            price_data: {
              currency: 'usd',
              product_data: {
                name: `Dewey ${input.plan.toUpperCase()} Plan`,
                description: `${planConfig.monthlyTokens.toLocaleString()} tokens/mo, ${planConfig.rateLimitRpm} RPM`,
              },
              unit_amount: planConfig.priceCents,
              recurring: { interval: 'month' },
            },
            quantity: 1,
          },
        ],
        success_url: input.successUrl ?? 'https://app.dewey.io/billing?success=true',
        cancel_url: input.cancelUrl ?? 'https://app.dewey.io/billing?canceled=true',
      });

      return {
        sessionId: session.id,
        checkoutUrl: session.url ?? `https://checkout.stripe.com/c/pay/${session.id}`,
      };
    }

    // Test mode fallback when Stripe credentials are not provided
    const testSessionId = `cs_test_${randomUUID()}`;
    return {
      sessionId: testSessionId,
      checkoutUrl: `https://checkout.stripe.com/pay/${testSessionId}`,
    };
  }

  async handleWebhook(
    rawBody: Buffer | string,
    signatureHeader: string | undefined,
  ): Promise<{ received: boolean; processed?: boolean; duplicate?: boolean }> {
    const config = getConfig();
    const stripe = this.getStripe();

    let event: Stripe.Event;

    if (stripe && config.STRIPE_WEBHOOK_SECRET) {
      if (!signatureHeader) {
        throw AppError.badRequest('Missing Stripe signature header');
      }
      try {
        event = stripe.webhooks.constructEvent(
          rawBody,
          signatureHeader,
          config.STRIPE_WEBHOOK_SECRET,
        );
      } catch (err) {
        logger.error({ err }, 'Stripe webhook signature verification failed');
        throw AppError.badRequest('Invalid Stripe webhook signature');
      }
    } else {
      // In test mode without secret: parse raw body safely
      try {
        const payloadStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf-8') : String(rawBody);
        event = JSON.parse(payloadStr) as Stripe.Event;
      } catch {
        throw AppError.badRequest('Malformed webhook payload');
      }
    }

    if (!event || !event.id) {
      throw AppError.badRequest('Invalid Stripe event payload');
    }

    // 1. Idempotency Check via stripe_events table
    const pool = getPool();
    const insertRes = await pool.query(
      `INSERT INTO stripe_events (id, event_type, status, payload)
       VALUES ($1, $2, 'processed', $3::jsonb)
       ON CONFLICT (id) DO NOTHING
       RETURNING id`,
      [event.id, event.type, JSON.stringify(event.data.object)],
    );

    // If row was not inserted, this event was already processed (idempotent ignore)
    if (insertRes.rows.length === 0) {
      logger.info({ eventId: event.id, type: event.type }, 'Duplicate Stripe event ignored');
      return { received: true, duplicate: true };
    }

    // 2. Process subscription / checkout completion event
    if (
      event.type === 'checkout.session.completed' ||
      event.type === 'customer.subscription.updated'
    ) {
      const sessionObj = event.data.object as {
        client_reference_id?: string | null;
        metadata?: Record<string, string | undefined>;
      };
      const orgId =
        sessionObj.client_reference_id ?? sessionObj.metadata?.orgId ?? sessionObj.metadata?.org_id;
      const targetPlan = (sessionObj.metadata?.plan ?? 'pro').toLowerCase();

      if (orgId && PLAN_CONFIGS[targetPlan]) {
        const planConfig = PLAN_CONFIGS[targetPlan]!;

        await pool.query(
          `UPDATE organizations
           SET plan = $1,
               monthly_token_quota = $2,
               rate_limit_rpm = $3,
               max_documents = $4,
               updated_at = NOW()
           WHERE id = $5`,
          [
            planConfig.plan,
            planConfig.monthlyTokens,
            planConfig.rateLimitRpm,
            planConfig.maxDocuments,
            orgId,
          ],
        );

        // Evict cached org rate limit
        try {
          const redis = getRedisClient();
          if (redis.status === 'wait') await redis.connect();
          await redis.del(`dewey:org_limit:${orgId}`);
        } catch {
          // ignore cache eviction errors
        }

        logger.info(
          { orgId, plan: planConfig.plan, quota: planConfig.monthlyTokens },
          'Organization plan upgraded via Stripe webhook',
        );
      }
    }

    return { received: true, processed: true };
  }
}
