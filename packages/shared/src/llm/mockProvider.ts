import { LLMProvider, LLMStreamChunk, LLMStreamRequest, LLMTokenUsage } from './types';

export interface MockLLMProviderOptions {
  name?: string;
  responseWords?: string[];
  failCount?: number;
  alwaysFail?: boolean;
  failureError?: Error;
  delayMs?: number;
  tokenUsage?: LLMTokenUsage;
}

export class MockLLMProvider implements LLMProvider {
  readonly name: string;
  private responseWords: string[];
  private failCount: number;
  private alwaysFail: boolean;
  private failureError: Error;
  private delayMs: number;
  private tokenUsage: LLMTokenUsage;
  public callsCount = 0;

  constructor(options: MockLLMProviderOptions = {}) {
    this.name = options.name ?? 'mock-llm';
    this.responseWords = options.responseWords ?? [
      'According',
      ' to',
      ' source',
      ' [1],',
      ' the',
      ' Dewey',
      ' system',
      ' provides',
      ' verified',
      ' answers.',
    ];
    this.failCount = options.failCount ?? 0;
    this.alwaysFail = options.alwaysFail ?? false;
    this.failureError = options.failureError ?? new Error(`Mock LLM ${this.name} failure`);
    this.delayMs = options.delayMs ?? 5;
    this.tokenUsage = options.tokenUsage ?? {
      promptTokens: 50,
      completionTokens: 25,
      totalTokens: 75,
    };
  }

  setResponseWords(words: string[]): void {
    this.responseWords = words;
  }

  setFailCount(count: number): void {
    this.failCount = count;
  }

  setAlwaysFail(fail: boolean): void {
    this.alwaysFail = fail;
  }

  async *generateStream(request: LLMStreamRequest): AsyncGenerator<LLMStreamChunk, void, unknown> {
    this.callsCount++;

    if (this.alwaysFail || this.failCount > 0) {
      if (this.failCount > 0) {
        this.failCount--;
      }
      throw this.failureError;
    }

    for (let i = 0; i < this.responseWords.length; i++) {
      if (request.signal?.aborted) {
        const abortErr = new Error('Request aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      }

      if (this.delayMs > 0) {
        await new Promise(resolve => setTimeout(resolve, this.delayMs));
      }

      const word = this.responseWords[i] ?? '';
      const isLast = i === this.responseWords.length - 1;

      yield {
        text: word,
        usage: isLast ? this.tokenUsage : undefined,
      };
    }
  }
}
