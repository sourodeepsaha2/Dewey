import { LLMProvider } from './types';
import { OpenAILLMProvider } from './openaiProvider';
import { ClaudeLLMProvider } from './claudeProvider';
import { MockLLMProvider } from './mockProvider';
import { ResilientLLMProvider } from './resilientProvider';
import { CircuitBreaker } from './circuitBreaker';
import { getConfig } from '../config/env';

export interface LLMFactoryOptions {
  mock?: boolean;
  mockPrimaryWords?: string[];
  mockSecondaryWords?: string[];
}

export function createDefaultLLMProvider(options: LLMFactoryOptions = {}): LLMProvider {
  const config = getConfig();

  if (options.mock || config.NODE_ENV === 'test') {
    const primaryMock = new MockLLMProvider({
      name: 'mock-primary',
      responseWords: options.mockPrimaryWords,
    });
    const secondaryMock = new MockLLMProvider({
      name: 'mock-secondary',
      responseWords: options.mockSecondaryWords ?? [
        'Fallback',
        ' answer',
        ' from',
        ' Claude',
        ' [1].',
      ],
    });

    return new ResilientLLMProvider({
      primary: primaryMock,
      secondary: secondaryMock,
      primaryCircuitBreaker: new CircuitBreaker({
        name: 'mock-primary-breaker',
        failureThreshold: config.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
        cooldownMs: config.CIRCUIT_BREAKER_COOLDOWN_MS,
      }),
      secondaryCircuitBreaker: new CircuitBreaker({
        name: 'mock-secondary-breaker',
        failureThreshold: config.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
        cooldownMs: config.CIRCUIT_BREAKER_COOLDOWN_MS,
      }),
      maxRetries: 2,
      baseDelayMs: 10,
    });
  }

  // Live Providers
  const primary = new OpenAILLMProvider();
  const secondary = config.ANTHROPIC_API_KEY ? new ClaudeLLMProvider() : undefined;

  return new ResilientLLMProvider({
    primary,
    secondary,
    primaryCircuitBreaker: new CircuitBreaker({
      name: 'openai-breaker',
      failureThreshold: config.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
      cooldownMs: config.CIRCUIT_BREAKER_COOLDOWN_MS,
    }),
    secondaryCircuitBreaker: secondary
      ? new CircuitBreaker({
          name: 'claude-breaker',
          failureThreshold: config.CIRCUIT_BREAKER_FAILURE_THRESHOLD,
          cooldownMs: config.CIRCUIT_BREAKER_COOLDOWN_MS,
        })
      : undefined,
    maxRetries: 2,
    baseDelayMs: 150,
  });
}
