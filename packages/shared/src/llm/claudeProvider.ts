import { LLMProvider, LLMStreamChunk, LLMStreamRequest, LLMTokenUsage } from './types';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

export class ClaudeLLMProvider implements LLMProvider {
  readonly name = 'claude';
  private apiKey?: string;
  private model: string;

  constructor(apiKey?: string, model?: string) {
    const config = getConfig();
    this.apiKey = apiKey ?? config.ANTHROPIC_API_KEY;
    this.model = model ?? config.ANTHROPIC_MODEL ?? 'claude-3-5-sonnet-20241022';
  }

  async *generateStream(request: LLMStreamRequest): AsyncGenerator<LLMStreamChunk, void, unknown> {
    if (!this.apiKey) {
      throw new Error('ANTHROPIC_API_KEY is not configured');
    }

    // Anthropic separates system prompt into top-level parameter
    const systemMessages = request.messages
      .filter(m => m.role === 'system')
      .map(m => m.content)
      .join('\n\n');

    const conversationMessages = request.messages
      .filter(m => m.role !== 'system')
      .map(m => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      }));

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.model,
        system: systemMessages || undefined,
        messages: conversationMessages,
        max_tokens: request.maxTokens ?? 1024,
        temperature: request.temperature ?? 0.2,
        stream: true,
      }),
      signal: request.signal,
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      logger.error({ status: response.status }, 'Claude chat stream error');
      throw new Error(`Claude API error (${response.status}): ${errText}`);
    }

    if (!response.body) {
      throw new Error('Claude returned empty response body');
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let inputTokens = 0;
    let outputTokens = 0;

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
          if (!trimmed.startsWith('data: ')) continue;
          const dataStr = trimmed.slice(6);

          try {
            const event = JSON.parse(dataStr) as {
              type?: string;
              delta?: { text?: string };
              message?: { usage?: { input_tokens?: number } };
              usage?: { output_tokens?: number };
            };

            if (event.type === 'message_start' && event.message?.usage?.input_tokens) {
              inputTokens = event.message.usage.input_tokens;
            } else if (event.type === 'content_block_delta' && event.delta?.text) {
              yield { text: event.delta.text };
            } else if (event.type === 'message_delta' && event.usage?.output_tokens) {
              outputTokens = event.usage.output_tokens;
            } else if (event.type === 'message_stop') {
              const usage: LLMTokenUsage = {
                promptTokens: inputTokens,
                completionTokens: outputTokens,
                totalTokens: inputTokens + outputTokens,
              };
              yield { text: '', usage };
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
