export interface ModelPrice {
  promptCostPerMillion: number; // in USD
  completionCostPerMillion: number; // in USD
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  'gpt-4o': {
    promptCostPerMillion: 2.5,
    completionCostPerMillion: 10.0,
  },
  'gpt-4o-mini': {
    promptCostPerMillion: 0.15,
    completionCostPerMillion: 0.6,
  },
  'claude-3-5-sonnet-20241022': {
    promptCostPerMillion: 3.0,
    completionCostPerMillion: 15.0,
  },
  'text-embedding-3-small': {
    promptCostPerMillion: 0.02,
    completionCostPerMillion: 0.0,
  },
  'mock-llm': {
    promptCostPerMillion: 0.0,
    completionCostPerMillion: 0.0,
  },
  'mock-primary': {
    promptCostPerMillion: 0.0,
    completionCostPerMillion: 0.0,
  },
  'mock-secondary': {
    promptCostPerMillion: 0.0,
    completionCostPerMillion: 0.0,
  },
  'mock-embedding': {
    promptCostPerMillion: 0.0,
    completionCostPerMillion: 0.0,
  },
};

export function calculateCostCents(
  model: string,
  promptTokens: number,
  completionTokens: number,
): number {
  const normalized = model.toLowerCase();
  const price =
    MODEL_PRICES[normalized] ??
    (normalized.includes('claude')
      ? MODEL_PRICES['claude-3-5-sonnet-20241022']!
      : normalized.includes('mini')
        ? MODEL_PRICES['gpt-4o-mini']!
        : normalized.includes('embedding')
          ? MODEL_PRICES['text-embedding-3-small']!
          : MODEL_PRICES['gpt-4o']!);

  const promptDollars = (promptTokens / 1_000_000) * price.promptCostPerMillion;
  const completionDollars = (completionTokens / 1_000_000) * price.completionCostPerMillion;
  const totalCents = (promptDollars + completionDollars) * 100;

  return Math.round(totalCents * 1_000_000) / 1_000_000;
}
