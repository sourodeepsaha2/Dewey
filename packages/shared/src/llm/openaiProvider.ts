import { LLMProvider, LLMStreamChunk, LLMStreamRequest, LLMTokenUsage } from './types';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

export class OpenAILLMProvider implements LLMProvider {
  readonly name = 'openai';
  private apiKey?: string;
  private model: string;

  constructor(apiKey?: string, model?: string) {
    const config = getConfig();
    this.apiKey = apiKey ?? config.OPENAI_API_KEY;
    this.model = model ?? config.OPENAI_MODEL ?? 'gpt-4o';
  }

  async *generateStream(request: LLMStreamRequest): AsyncGenerator<LLMStreamChunk, void, unknown> {
    if (!this.apiKey) {
      throw new Error('OPENAI_API_KEY is not configured');
    }

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages: request.messages,
        temperature: request.temperature ?? 0.2,
        max_tokens: request.maxTokens,
        stream: true,
        stream_options: { include_usage: true },
      }),
      signal: request.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      logger.error({ status: response.status }, 'OpenAI chat stream error');
      throw new Error(`OpenAI API error (${response.status}): ${errText}`);
    }

    if (!response.body) {
      throw new Error('OpenAI returned empty response body');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    try {
      while (true) {
        if (request.signal?.aborted) {
          await reader.cancel().catch(() => {});
          const abortErr = new Error('Request aborted');
          abortErr.name = 'AbortError';
          throw abortErr;
        }

        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          const dataStr = trimmed.slice(6);
          if (dataStr === '[DONE]') continue;

          try {
            const parsed = JSON.parse(dataStr) as {
              choices?: Array<{ delta?: { content?: string } }>;
              usage?: {
                prompt_tokens?: number;
                completion_tokens?: number;
                total_tokens?: number;
              };
            };

            const text = parsed.choices?.[0]?.delta?.content ?? '';
            let usage: LLMTokenUsage | undefined;
            if (parsed.usage) {
              usage = {
                promptTokens: parsed.usage.prompt_tokens ?? 0,
                completionTokens: parsed.usage.completion_tokens ?? 0,
                totalTokens: parsed.usage.total_tokens ?? 0,
              };
            }

            if (text || usage) {
              yield { text, usage };
            }
          } catch {
            // Ignore malformed line
          }
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}
