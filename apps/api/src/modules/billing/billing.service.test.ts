import { BillingService } from './billing.service';

// Mock getPool and getRedisClient for unit testing
const mockQuery = jest.fn();
jest.mock('@dewey/shared', () => {
  const actual = jest.requireActual('@dewey/shared');
  return {
    ...actual,
    getPool: () => ({
      query: mockQuery,
    }),
    getRedisClient: () => ({
      status: 'ready',
      connect: jest.fn(),
      del: jest.fn(),
    }),
  };
});

describe('BillingService (Stripe Checkout & Webhook Idempotency)', () => {
  let billingService: BillingService;
  const orgId = '11111111-2222-3333-4444-555555555555';

  beforeEach(() => {
    billingService = new BillingService();
    mockQuery.mockReset();
  });

  it('creates test mode checkout session with plan metadata', async () => {
    const result = await billingService.createCheckoutSession(orgId, {
      plan: 'pro',
    });

    expect(result.sessionId).toContain('cs_test_');
    expect(result.checkoutUrl).toContain('checkout.stripe.com');
  });

  it('processes checkout.session.completed webhook and updates organization plan', async () => {
    const eventPayload = {
      id: 'evt_test_12345',
      type: 'checkout.session.completed',
      data: {
        object: {
          client_reference_id: orgId,
          metadata: { plan: 'pro' },
        },
      },
    };

    // First insert into stripe_events succeeds (returns row id)
    mockQuery.mockResolvedValueOnce({ rows: [{ id: 'evt_test_12345' }] });
    // Update organizations query succeeds
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await billingService.handleWebhook(JSON.stringify(eventPayload), undefined);
    expect(result.received).toBe(true);
    expect(result.processed).toBe(true);

    // Verify update query parameters
    expect(mockQuery).toHaveBeenCalledTimes(2);
    const updateCall = mockQuery.mock.calls[1];
    expect(updateCall[0]).toContain('UPDATE organizations');
    expect(updateCall[1][0]).toBe('pro');
    expect(updateCall[1][1]).toBe(2_000_000); // 2M tokens
    expect(updateCall[1][2]).toBe(300); // 300 RPM
    expect(updateCall[1][3]).toBe(1000); // 1000 docs
    expect(updateCall[1][4]).toBe(orgId);
  });

  it('ignores duplicate webhook replay via stripe_events idempotency check', async () => {
    const eventPayload = {
      id: 'evt_test_duplicate_999',
      type: 'checkout.session.completed',
      data: {
        object: {
          client_reference_id: orgId,
          metadata: { plan: 'enterprise' },
        },
      },
    };

    // Simulate ON CONFLICT DO NOTHING -> 0 rows returned
    mockQuery.mockResolvedValueOnce({ rows: [] });

    const result = await billingService.handleWebhook(JSON.stringify(eventPayload), undefined);
    expect(result.received).toBe(true);
    expect(result.duplicate).toBe(true);

    // Update organizations query must NOT have been called!
    expect(mockQuery).toHaveBeenCalledTimes(1);
    expect(mockQuery.mock.calls[0][0]).toContain('INSERT INTO stripe_events');
  });
});
