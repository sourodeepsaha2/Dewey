import { Reranker } from './types';
import { NoopReranker } from './noopReranker';
import { CrossEncoderReranker } from './crossEncoderReranker';
import { LLMReranker } from './llmReranker';
import { LLMProvider } from '../llm/types';

export function getReranker(type = 'noop', llmProvider?: LLMProvider): Reranker {
  switch (type.toLowerCase()) {
    case 'cross-encoder':
    case 'cross_encoder':
      return new CrossEncoderReranker();
    case 'llm':
      return new LLMReranker(llmProvider);
    case 'noop':
    default:
      return new NoopReranker();
  }
}
