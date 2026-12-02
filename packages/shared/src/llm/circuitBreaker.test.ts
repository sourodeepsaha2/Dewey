import { CircuitBreaker } from './circuitBreaker';

describe('CircuitBreaker', () => {
  it('starts in CLOSED state and allows execution', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 100 });
    expect(breaker.getState()).toBe('CLOSED');
    expect(breaker.canExecute()).toBe(true);
  });

  it('transitions to OPEN after failureThreshold consecutive failures', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 100 });
    breaker.recordFailure();
    expect(breaker.getState()).toBe('CLOSED');
    expect(breaker.canExecute()).toBe(true);

    breaker.recordFailure();
    expect(breaker.getState()).toBe('OPEN');
    expect(breaker.canExecute()).toBe(false);
  });

  it('resets consecutive failures when recordSuccess is called in CLOSED state', () => {
    const breaker = new CircuitBreaker({ failureThreshold: 3, cooldownMs: 100 });
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.getConsecutiveFailures()).toBe(2);

    breaker.recordSuccess();
    expect(breaker.getConsecutiveFailures()).toBe(0);
    expect(breaker.getState()).toBe('CLOSED');
  });

  it('transitions to HALF_OPEN after cooldownMs and allows 1 probe call', async () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 50 });
    breaker.recordFailure();
    breaker.recordFailure();
    expect(breaker.getState()).toBe('OPEN');
    expect(breaker.canExecute()).toBe(false);

    // Wait for cooldown
    await new Promise(r => setTimeout(r, 60));

    expect(breaker.getState()).toBe('HALF_OPEN');
    // First probe allowed
    expect(breaker.canExecute()).toBe(true);
    // Subsequent calls while probe is in flight blocked
    expect(breaker.canExecute()).toBe(false);

    // Successful probe closes breaker
    breaker.recordSuccess();
    expect(breaker.getState()).toBe('CLOSED');
    expect(breaker.canExecute()).toBe(true);
  });

  it('re-opens breaker if probe fails during HALF_OPEN', async () => {
    const breaker = new CircuitBreaker({ failureThreshold: 2, cooldownMs: 50 });
    breaker.recordFailure();
    breaker.recordFailure();

    await new Promise(r => setTimeout(r, 60));
    expect(breaker.getState()).toBe('HALF_OPEN');

    expect(breaker.canExecute()).toBe(true);
    breaker.recordFailure();

    expect(breaker.getState()).toBe('OPEN');
    expect(breaker.canExecute()).toBe(false);
  });
});
