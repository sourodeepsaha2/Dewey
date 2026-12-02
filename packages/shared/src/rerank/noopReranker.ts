import { Reranker, ScoredChunk } from './types';

export class NoopReranker implements Reranker {
  readonly name = 'noop';

  async rerank(_query: string, chunks: ScoredChunk[], topK?: number): Promise<ScoredChunk[]> {
    const sorted = [...chunks].sort((a, b) => b.score - a.score);
    return typeof topK === 'number' && topK > 0 ? sorted.slice(0, topK) : sorted;
  }
}
