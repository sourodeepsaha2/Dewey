import { EmbeddingProvider } from './types';
import { MockEmbeddingProvider } from './mockProvider';
import { OpenAIEmbeddingProvider } from './openaiProvider';
import { getConfig } from '../config/env';

export function getEmbeddingProvider(preferredName?: string): EmbeddingProvider {
  const config = getConfig();

  if (preferredName === 'openai' || (!preferredName && config.OPENAI_API_KEY)) {
    return new OpenAIEmbeddingProvider();
  }

  return new MockEmbeddingProvider();
}
