import { calculateCostCents, MODEL_PRICES } from './pricingTable';

describe('Pricing Table', () => {
  it('calculates cost for GPT-4o accurately', () => {
    // 100,000 prompt tokens ($2.50 / 1M = $0.25 = 25 cents)
    // 50,000 completion tokens ($10.00 / 1M = $0.50 = 50 cents)
    // Total = 75 cents
    const cost = calculateCostCents('gpt-4o', 100_000, 50_000);
    expect(cost).toBeCloseTo(75.0, 3);
  });

  it('calculates cost for Claude 3.5 Sonnet', () => {
    // 1M prompt ($3.00 = 300 cents) + 1M completion ($15.00 = 1500 cents) = 1800 cents
    const cost = calculateCostCents('claude-3-5-sonnet-20241022', 1_000_000, 1_000_000);
    expect(cost).toBeCloseTo(1800.0, 1);
  });

  it('calculates cost for embedding model', () => {
    // 1M tokens ($0.02 = 2 cents)
    const cost = calculateCostCents('text-embedding-3-small', 1_000_000, 0);
    expect(cost).toBeCloseTo(2.0, 3);
  });

  it('calculates 0 cost for mock models', () => {
    expect(calculateCostCents('mock-llm', 500, 200)).toBe(0);
    expect(calculateCostCents('mock-primary', 500, 200)).toBe(0);
    expect(calculateCostCents('mock-embedding', 500, 0)).toBe(0);
  });

  it('contains expected price configurations', () => {
    expect(MODEL_PRICES['gpt-4o']).toBeDefined();
    expect(MODEL_PRICES['claude-3-5-sonnet-20241022']).toBeDefined();
    expect(MODEL_PRICES['text-embedding-3-small']).toBeDefined();
  });
});
