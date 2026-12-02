import { ChunkingStrategy, ChunkingOptions, Chunk } from './types';
import { ParsedPage } from '../parsers/types';

export class RecursiveSplitterStrategy implements ChunkingStrategy {
  public readonly name = 'recursive_character_splitter';

  private readonly separators: string[] = ['\n\n', '\n', '. ', '? ', '! ', '; ', ' ', ''];

  private estimateTokens(text: string): number {
    return Math.max(1, Math.ceil(text.length / 4));
  }

  private splitText(text: string, maxTokens: number, separatorIndex = 0): string[] {
    const estimated = this.estimateTokens(text);
    if (estimated <= maxTokens || separatorIndex >= this.separators.length) {
      return text.trim().length > 0 ? [text.trim()] : [];
    }

    const separator = this.separators[separatorIndex] ?? '';
    const parts = separator === '' ? text.split('') : text.split(separator);

    const result: string[] = [];
    for (const part of parts) {
      const partTokens = this.estimateTokens(part);
      if (partTokens <= maxTokens) {
        if (part.trim().length > 0) result.push(part.trim());
      } else {
        const subParts = this.splitText(part, maxTokens, separatorIndex + 1);
        result.push(...subParts);
      }
    }

    return result;
  }

  public async chunk(pages: ParsedPage[], options?: ChunkingOptions): Promise<Chunk[]> {
    const targetTokens = options?.targetTokens ?? 500;
    const overlapPercentage = options?.overlapPercentage ?? 0.12; // 12% (10-15% target)
    const overlapTokens = Math.max(1, Math.floor(targetTokens * overlapPercentage));

    const chunks: Chunk[] = [];
    let globalChunkIndex = 0;

    for (const page of pages) {
      const pageText = page.text.trim();
      if (!pageText) continue;

      const segments = this.splitText(pageText, targetTokens);
      if (segments.length === 0) continue;

      let currentSegmentList: string[] = [];
      let currentTokens = 0;

      for (const segment of segments) {
        const segmentTokens = this.estimateTokens(segment);

        if (currentTokens + segmentTokens > targetTokens && currentSegmentList.length > 0) {
          // Emit chunk
          const chunkContent = currentSegmentList.join(' ');
          chunks.push({
            chunkIndex: globalChunkIndex++,
            content: chunkContent,
            pageNumber: page.pageNumber,
            tokenCount: currentTokens,
          });

          // Maintain overlap window from end of currentSegmentList
          const overlapSegments: string[] = [];
          let accumulatedOverlapTokens = 0;

          for (let i = currentSegmentList.length - 1; i >= 0; i--) {
            const seg = currentSegmentList[i];
            if (!seg) continue;
            const t = this.estimateTokens(seg);
            if (accumulatedOverlapTokens + t <= overlapTokens) {
              overlapSegments.unshift(seg);
              accumulatedOverlapTokens += t;
            } else {
              break;
            }
          }

          currentSegmentList = overlapSegments;
          currentTokens = accumulatedOverlapTokens;
        }

        currentSegmentList.push(segment);
        currentTokens += segmentTokens;
      }

      if (currentSegmentList.length > 0) {
        const chunkContent = currentSegmentList.join(' ');
        chunks.push({
          chunkIndex: globalChunkIndex++,
          content: chunkContent,
          pageNumber: page.pageNumber,
          tokenCount: currentTokens,
        });
      }
    }

    return chunks;
  }
}

export const defaultChunkingStrategy = new RecursiveSplitterStrategy();
