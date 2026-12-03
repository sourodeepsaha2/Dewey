import { ParsedPage } from '../parsers/types';
import { Chunk, ChunkingOptions, ChunkingStrategy } from './types';
import { RecursiveSplitterStrategy } from './recursiveSplitter';

interface MarkdownSection {
  heading: string | null;
  content: string;
}

function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/**
 * Heading-aware Markdown chunking strategy.
 * Splits documents along Markdown headings (# through ######), preserves
 * section heading metadata on each chunk, and delegates sections exceeding
 * targetTokens to RecursiveSplitterStrategy.
 */
export class MarkdownChunker implements ChunkingStrategy {
  public readonly name = 'markdown-heading-splitter';
  private readonly fallbackSplitter = new RecursiveSplitterStrategy();

  public async chunk(pages: ParsedPage[], options?: ChunkingOptions): Promise<Chunk[]> {
    const targetTokens = options?.targetTokens ?? 500;
    const overlapPercentage = options?.overlapPercentage ?? 0.12;

    const allChunks: Chunk[] = [];
    let globalChunkIndex = 0;

    for (const page of pages) {
      const sections = this.splitByHeadings(page.text);

      for (const section of sections) {
        const trimmed = section.content.trim();
        if (!trimmed) continue;

        const tokenCount = estimateTokens(trimmed);
        if (tokenCount <= targetTokens) {
          allChunks.push({
            chunkIndex: globalChunkIndex++,
            content: trimmed,
            pageNumber: page.pageNumber,
            tokenCount,
            metadata: section.heading ? { sectionHeading: section.heading } : {},
          });
        } else {
          const subChunks = await this.fallbackSplitter.chunk(
            [{ pageNumber: page.pageNumber, text: trimmed }],
            { targetTokens, overlapPercentage },
          );
          for (const sub of subChunks) {
            allChunks.push({
              chunkIndex: globalChunkIndex++,
              content: sub.content,
              pageNumber: page.pageNumber,
              tokenCount: sub.tokenCount,
              metadata: {
                ...(sub.metadata ?? {}),
                ...(section.heading ? { sectionHeading: section.heading } : {}),
              },
            });
          }
        }
      }
    }

    return allChunks;
  }

  private splitByHeadings(text: string): MarkdownSection[] {
    const lines = text.split(/\r?\n/);
    const sections: MarkdownSection[] = [];

    let currentHeading: string | null = null;
    let buffer: string[] = [];

    const flush = () => {
      const body = buffer.join('\n').trim();
      if (body) {
        sections.push({ heading: currentHeading, content: body });
      }
      buffer = [];
    };

    for (const line of lines) {
      const headingMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (headingMatch && headingMatch[2]) {
        flush();
        currentHeading = headingMatch[2].trim();
        buffer.push(line);
      } else {
        buffer.push(line);
      }
    }

    flush();
    return sections;
  }
}
