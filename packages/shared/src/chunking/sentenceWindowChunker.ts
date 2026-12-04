import { ParsedPage } from '../parsers/types';
import { Chunk, ChunkingOptions, ChunkingStrategy } from './types';

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/**
 * Sentence-boundary chunking strategy.
 * Splits text into sentences and groups them into token-bounded windows with
 * overlapping trailing sentences to preserve semantic continuity across chunks.
 */
export class SentenceWindowChunker implements ChunkingStrategy {
  public readonly name = 'sentence-window-splitter';

  public async chunk(pages: ParsedPage[], options?: ChunkingOptions): Promise<Chunk[]> {
    const targetTokens = options?.targetTokens ?? 500;
    const overlapPercentage = options?.overlapPercentage ?? 0.12;
    const overlapTokenBudget = Math.max(1, Math.floor(targetTokens * overlapPercentage));

    const allChunks: Chunk[] = [];
    let globalChunkIndex = 0;

    for (const page of pages) {
      const sentences = this.splitIntoSentences(page.text);
      if (sentences.length === 0) continue;

      let windowSentences: string[] = [];
      let windowTokens = 0;

      const emitWindow = () => {
        const content = windowSentences.join(' ').trim();
        if (!content) return;
        allChunks.push({
          chunkIndex: globalChunkIndex++,
          content,
          pageNumber: page.pageNumber,
          tokenCount: estimateTokens(content),
          metadata: { sentenceCount: windowSentences.length },
        });
      };

      for (const sentence of sentences) {
        const sentenceTokens = estimateTokens(sentence);

        if (windowSentences.length > 0 && windowTokens + sentenceTokens > targetTokens) {
          emitWindow();

          // Carry over trailing sentences up to overlapTokenBudget
          const carry: string[] = [];
          let carryTokens = 0;
          for (let i = windowSentences.length - 1; i >= 0; i--) {
            const candidate = windowSentences[i];
            if (!candidate) continue;
            const candidateTokens = estimateTokens(candidate);
            if (carry.length > 0 && carryTokens + candidateTokens > overlapTokenBudget) {
              break;
            }
            carry.unshift(candidate);
            carryTokens += candidateTokens;
          }

          windowSentences = carry;
          windowTokens = carryTokens;
        }

        windowSentences.push(sentence);
        windowTokens += sentenceTokens;
      }

      if (windowSentences.length > 0) {
        emitWindow();
      }
    }

    return allChunks;
  }

  private splitIntoSentences(text: string): string[] {
    const normalized = text.replace(/\s+/g, ' ').trim();
    if (!normalized) return [];
    return normalized
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(Boolean);
  }
}
