import { LLMProvider, LLMStreamChunk, LLMStreamRequest } from './types';
import { CircuitBreaker, CircuitBreakerOpenError } from './circuitBreaker';
import { AppError } from '../errors/AppError';
import { logger } from '../logging/logger';

export interface ResilientLLMProviderOptions {
  primary: LLMProvider;
  secondary?: LLMProvider;
  primaryCircuitBreaker?: CircuitBreaker;
  secondaryCircuitBreaker?: CircuitBreaker;
  maxRetries?: number;
  baseDelayMs?: number;
}

export class ResilientLLMProvider implements LLMProvider {
  readonly name: string;
  readonly primary: LLMProvider;
  readonly secondary?: LLMProvider;
  readonly primaryBreaker: CircuitBreaker;
  readonly secondaryBreaker?: CircuitBreaker;
  readonly maxRetries: number;
  readonly baseDelayMs: number;

  constructor(options: ResilientLLMProviderOptions) {
    this.primary = options.primary;
    this.secondary = options.secondary;
    this.name = `resilient(${this.primary.name}${this.secondary ? ` -> ${this.secondary.name}` : ''})`;
    this.primaryBreaker =
      options.primaryCircuitBreaker ?? new CircuitBreaker({ name: `breaker-${this.primary.name}` });
    this.secondaryBreaker =
      options.secondaryCircuitBreaker ??
      (this.secondary ? new CircuitBreaker({ name: `breaker-${this.secondary.name}` }) : undefined);
    this.maxRetries = options.maxRetries ?? 2;
    this.baseDelayMs = options.baseDelayMs ?? 100;
  }

  private async sleep(ms: number, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) {
      const err = new Error('Request aborted');
      err.name = 'AbortError';
      throw err;
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(resolve, ms);
      if (signal) {
        signal.addEventListener(
          'abort',
          () => {
            clearTimeout(timer);
            const err = new Error('Request aborted');
            err.name = 'AbortError';
            reject(err);
          },
          { once: true },
        );
      }
    });
  }

  private isAbortError(err: unknown): boolean {
    return (
      err instanceof Error &&
      (err.name === 'AbortError' || err.message.toLowerCase().includes('aborted'))
    );
  }

  private async *streamFromProvider(
    provider: LLMProvider,
    breaker: CircuitBreaker,
    request: LLMStreamRequest,
  ): AsyncGenerator<LLMStreamChunk, void, unknown> {
    if (!breaker.canExecute()) {
      throw new CircuitBreakerOpenError(breaker.name);
    }

    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      if (request.signal?.aborted) {
        const err = new Error('Request aborted');
        err.name = 'AbortError';
        throw err;
      }

      if (attempt > 0) {
        const jitter = Math.random() * 50;
        const delay = this.baseDelayMs * Math.pow(2, attempt - 1) + jitter;
        logger.warn(
          { provider: provider.name, attempt, delay: Math.round(delay) },
          'Retrying LLM call with backoff',
        );
        await this.sleep(delay, request.signal);
      }

      let hasYielded = false;
      try {
        const stream = provider.generateStream(request);
        for await (const chunk of stream) {
          hasYielded = true;
          yield chunk;
        }
        // Successfully streamed without error
        breaker.recordSuccess();
        return;
      } catch (err) {
        if (this.isAbortError(err)) {
          // Client canceled request: do not record as breaker failure, do not retry
          throw err;
        }

        lastError = err;
        breaker.recordFailure();

        // If tokens were already sent to client, rethrow immediately to avoid partial-stream duplication
        if (hasYielded) {
          throw err;
        }

        logger.warn(
          {
            provider: provider.name,
            attempt,
            err: err instanceof Error ? err.message : String(err),
          },
          'LLM provider stream attempt failed',
        );

        if (!breaker.canExecute()) {
          // Breaker tripped open
          break;
        }
      }
    }

    throw lastError ?? new Error(`Provider ${provider.name} failed after retries`);
  }

  async *generateStream(request: LLMStreamRequest): AsyncGenerator<LLMStreamChunk, void, unknown> {
    // 1. Try Primary Provider
    try {
      yield* this.streamFromProvider(this.primary, this.primaryBreaker, request);
      return;
    } catch (primaryErr) {
      if (this.isAbortError(primaryErr)) {
        throw primaryErr;
      }

      logger.warn(
        {
          primary: this.primary.name,
          err: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
          hasSecondary: Boolean(this.secondary),
        },
        'Primary LLM provider failed, attempting fallback',
      );

      // 2. Fallback to Secondary Provider if available
      if (this.secondary && this.secondaryBreaker) {
        try {
          yield* this.streamFromProvider(this.secondary, this.secondaryBreaker, request);
          return;
        } catch (secondaryErr) {
          if (this.isAbortError(secondaryErr)) {
            throw secondaryErr;
          }

          logger.error(
            {
              primary: this.primary.name,
              secondary: this.secondary.name,
              err: secondaryErr instanceof Error ? secondaryErr.message : String(secondaryErr),
            },
            'Both primary and secondary LLM providers failed',
          );
        }
      }

      throw AppError.serviceUnavailable(
        'All configured LLM providers are currently unavailable or circuit breakers are open',
      );
    }
  }
}
