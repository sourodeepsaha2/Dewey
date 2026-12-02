import { Reranker, ScoredChunk } from './types';
import { LLMProvider } from '../llm/types';

export class LLMReranker implements Reranker {
  readonly name = 'llm-reranker';

  constructor(private llmProvider?: LLMProvider) {}

  async rerank(query: string, chunks: ScoredChunk[], topK?: number): Promise<ScoredChunk[]> {
    if (chunks.length === 0) return [];
    if (!this.llmProvider) {
      // Fallback if no LLM provider supplied
      const sorted = [...chunks].sort((a, b) => b.score - a.score);
      return typeof topK === 'number' && topK > 0 ? sorted.slice(0, topK) : sorted;
    }

    // For LLM reranking: score relevance of each candidate chunk
    const scored = [...chunks];
    try {
      const prompt = `Given the query "${query}", evaluate the relevance of the following passages to the query on a scale from 0 to 10. Output only a JSON array of scores, e.g. [8, 5, 2].
Passages:
${chunks.map((c, idx) => `[${idx}] ${c.content.slice(0, 300)}`).join('\n')}`;

      const stream = this.llmProvider.generateStream({
        messages: [{ role: 'user', content: prompt }],
        temperature: 0,
        maxTokens: 100,
      });

      let fullText = '';
      for await (const chunk of stream) {
        fullText += chunk.text;
      }

      const match = fullText.match(/\[([\d\s,.]+)\]/);
      if (match && match[1]) {
        const scores = match[1].split(',').map(s => parseFloat(s.trim()));
        for (let i = 0; i < scored.length; i++) {
          const rawScore = scores[i];
          if (typeof rawScore === 'number' && !isNaN(rawScore) && scored[i]) {
            scored[i]!.score = rawScore / 10;
          }
        }
      }
    } catch {
      // Graceful degradation: maintain initial ranking
    }

    scored.sort((a, b) => b.score - a.score);
    return typeof topK === 'number' && topK > 0 ? scored.slice(0, topK) : scored;
  }
}
