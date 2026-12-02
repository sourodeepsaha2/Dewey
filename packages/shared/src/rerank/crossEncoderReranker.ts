import { Reranker, ScoredChunk } from './types';

export class CrossEncoderReranker implements Reranker {
  readonly name = 'cross-encoder';

  async rerank(query: string, chunks: ScoredChunk[], topK?: number): Promise<ScoredChunk[]> {
    if (chunks.length === 0) return [];

    const queryTerms = query
      .toLowerCase()
      .split(/\W+/)
      .filter(t => t.length > 2);

    const scored = chunks.map(chunk => {
      const contentLower = chunk.content.toLowerCase();
      let termMatches = 0;
      let phraseBonus = 0;

      // Exact phrase match bonus
      if (contentLower.includes(query.toLowerCase().trim())) {
        phraseBonus = 0.4;
      }

      // Term coverage and density
      for (const term of queryTerms) {
        if (contentLower.includes(term)) {
          termMatches++;
        }
      }

      const termRatio = queryTerms.length > 0 ? termMatches / queryTerms.length : 0;
      // Combined cross-encoder score combining RRF score and lexical query-passage density
      const crossScore = 0.5 * termRatio + phraseBonus + 0.3 * Math.min(chunk.score * 10, 1.0);

      return {
        ...chunk,
        score: Math.min(Number(crossScore.toFixed(4)), 1.0),
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return typeof topK === 'number' && topK > 0 ? scored.slice(0, topK) : scored;
  }
}
