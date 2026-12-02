import { ParsedPage } from '../parsers/types';

export interface Chunk {
  chunkIndex: number;
  content: string;
  pageNumber: number;
  tokenCount: number;
  metadata?: Record<string, unknown>;
}

export interface ChunkingOptions {
  targetTokens?: number; // Default 500 tokens
  overlapPercentage?: number; // Default 0.12 (12% overlap, within 10-15%)
}

export interface ChunkingStrategy {
  readonly name: string;
  chunk(pages: ParsedPage[], options?: ChunkingOptions): Promise<Chunk[]>;
}
