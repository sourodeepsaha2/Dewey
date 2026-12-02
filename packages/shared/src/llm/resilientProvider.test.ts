import { ResilientLLMProvider } from './resilientProvider';
import { MockLLMProvider } from './mockProvider';
import { CircuitBreaker } from './circuitBreaker';

describe('ResilientLLMProvider (Fallback, Retries & Circuit Breaker)', () => {
  it('streams successfully from primary provider', async () => {
    const primary = new MockLLMProvider({
      name: 'primary',
      responseWords: ['Hello', ' from', ' primary'],
      delayMs: 1,
    });
    const secondary = new MockLLMProvider({
      name: 'secondary',
      responseWords: ['Hello', ' from', ' secondary'],
      delayMs: 1,
    });

    const resilient = new ResilientLLMProvider({
      primary,
      secondary,
      maxRetries: 1,
      baseDelayMs: 5,
    });

    const chunks: string[] = [];
    for await (const chunk of resilient.generateStream({
      messages: [{ role: 'user', content: 'test' }],
    })) {
      chunks.push(chunk.text);
    }

    expect(chunks.join('')).toBe('Hello from primary');
    expect(primary.callsCount).toBe(1);
    expect(secondary.callsCount).toBe(0);
  });

  it('retries primary with backoff on transient failure and succeeds', async () => {
    const primary = new MockLLMProvider({
      name: 'primary',
      responseWords: ['Recovered', ' answer'],
      failCount: 1, // fails on first attempt, succeeds on second
      delayMs: 1,
    });

    const resilient = new ResilientLLMProvider({
      primary,
      maxRetries: 2,
      baseDelayMs: 5,
    });

    const chunks: string[] = [];
    for await (const chunk of resilient.generateStream({
      messages: [{ role: 'user', content: 'test' }],
    })) {
      chunks.push(chunk.text);
    }

    expect(chunks.join('')).toBe('Recovered answer');
    expect(primary.callsCount).toBe(2);
  });

  it('falls back to secondary provider when primary retries are exhausted', async () => {
    const primary = new MockLLMProvider({
      name: 'primary',
      alwaysFail: true,
      delayMs: 1,
    });
    const secondary = new MockLLMProvider({
      name: 'secondary',
      responseWords: ['Fallback', ' content'],
      delayMs: 1,
    });

    const resilient = new ResilientLLMProvider({
      primary,
      secondary,
      maxRetries: 1,
      baseDelayMs: 5,
    });

    const chunks: string[] = [];
    for await (const chunk of resilient.generateStream({
      messages: [{ role: 'user', content: 'test' }],
    })) {
      chunks.push(chunk.text);
    }

    expect(chunks.join('')).toBe('Fallback content');
    // Primary was called twice (initial + 1 retry)
    expect(primary.callsCount).toBe(2);
    // Secondary was called once and succeeded
    expect(secondary.callsCount).toBe(1);
  });

  it('trips primary circuit breaker OPEN after consecutive failures and bypasses primary directly', async () => {
    const primary = new MockLLMProvider({
      name: 'primary',
      alwaysFail: true,
      delayMs: 1,
    });
    const secondary = new MockLLMProvider({
      name: 'secondary',
      responseWords: ['Secondary', ' response'],
      delayMs: 1,
    });

    const primaryBreaker = new CircuitBreaker({
      name: 'primary-breaker',
      failureThreshold: 2,
      cooldownMs: 100,
    });

    const resilient = new ResilientLLMProvider({
      primary,
      secondary,
      primaryCircuitBreaker: primaryBreaker,
      maxRetries: 1,
      baseDelayMs: 2,
    });

    // Call 1: primary attempts 2 times and fails -> trips breaker OPEN
    for await (const _ of resilient.generateStream({
      messages: [{ role: 'user', content: 'call 1' }],
    })) {
      // consume
    }
    expect(primaryBreaker.getState()).toBe('OPEN');
    expect(primary.callsCount).toBe(2);

    // Call 2: primary breaker is OPEN, fails fast without invoking primary
    for await (const _ of resilient.generateStream({
      messages: [{ role: 'user', content: 'call 2' }],
    })) {
      // consume
    }
    // primary.callsCount should NOT have incremented!
    expect(primary.callsCount).toBe(2);
    expect(secondary.callsCount).toBe(2);
  });

  it('throws serviceUnavailable when both primary and secondary fail', async () => {
    const primary = new MockLLMProvider({ name: 'primary', alwaysFail: true, delayMs: 1 });
    const secondary = new MockLLMProvider({ name: 'secondary', alwaysFail: true, delayMs: 1 });

    const resilient = new ResilientLLMProvider({
      primary,
      secondary,
      maxRetries: 0,
      baseDelayMs: 2,
    });

    await expect(async () => {
      for await (const _ of resilient.generateStream({
        messages: [{ role: 'user', content: 'test' }],
      })) {
        // consume
      }
    }).rejects.toThrow();
  });

  it('cancels call immediately when AbortSignal is triggered and does not record breaker failure', async () => {
    const primary = new MockLLMProvider({
      name: 'primary',
      responseWords: ['1', '2', '3', '4', '5'],
      delayMs: 50,
    });
    const primaryBreaker = new CircuitBreaker({ failureThreshold: 2 });

    const resilient = new ResilientLLMProvider({
      primary,
      primaryCircuitBreaker: primaryBreaker,
      maxRetries: 2,
      baseDelayMs: 5,
    });

    const controller = new AbortController();
    setTimeout(() => {
      controller.abort();
    }, 20);

    await expect(async () => {
      for await (const _ of resilient.generateStream({
        messages: [{ role: 'user', content: 'test' }],
        signal: controller.signal,
      })) {
        // consume
      }
    }).rejects.toThrow('Request aborted');

    // Breaker should remain CLOSED with 0 failures
    expect(primaryBreaker.getState()).toBe('CLOSED');
    expect(primaryBreaker.getConsecutiveFailures()).toBe(0);
  });
});
