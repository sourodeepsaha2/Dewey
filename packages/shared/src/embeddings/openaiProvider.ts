import { EmbeddingProvider } from './types';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

export class OpenAIEmbeddingProvider implements EmbeddingProvider {
  public readonly name = 'openai';
  public readonly dimension = 1536;
  private readonly model: string;
  private readonly batchSize: number;

  constructor(options?: { model?: string; batchSize?: number }) {
    this.model = options?.model || 'text-embedding-3-small';
    this.batchSize = options?.batchSize || 64;
  }

  public async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const config = getConfig();
    const apiKey = config.OPENAI_API_KEY;

    if (!apiKey) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    const allEmbeddings: number[][] = [];

    // Process in batches
    for (let i = 0; i < texts.length; i += this.batchSize) {
      const slice = texts.slice(i, i + this.batchSize);
      const batchEmbeddings = await this.callOpenAiWithRetry(slice, apiKey);
      allEmbeddings.push(...batchEmbeddings);
    }

    return allEmbeddings;
  }

  private async callOpenAiWithRetry(
    texts: string[],
    apiKey: string,
    maxRetries = 3,
    baseDelayMs = 300,
  ): Promise<number[][]> {
    let attempt = 0;

    while (attempt <= maxRetries) {
      try {
        const response = await fetch('https://api.openai.com/v1/embeddings', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model: this.model,
            input: texts,
          }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`OpenAI API error (${response.status}): ${errorText}`);
        }

        const data = (await response.json()) as {
          data: Array<{ embedding: number[]; index: number }>;
        };

        return data.data.sort((a, b) => a.index - b.index).map(item => item.embedding);
      } catch (err) {
        attempt++;
        if (attempt > maxRetries) {
          logger.error(
            { err: (err as Error).message },
            'Exceeded maximum retries for OpenAI embeddings',
          );
          throw err;
        }

        // Exponential backoff with jitter
        const delay = Math.min(5000, baseDelayMs * Math.pow(2, attempt)) + Math.random() * 100;
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }

    throw new Error('Unexpected retry loop termination');
  }
}
