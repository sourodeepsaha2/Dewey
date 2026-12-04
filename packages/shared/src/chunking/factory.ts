import { AppError } from '../errors/AppError';
import { ChunkingStrategy } from './types';
import { RecursiveSplitterStrategy } from './recursiveSplitter';
import { MarkdownChunker } from './markdownChunker';
import { SentenceWindowChunker } from './sentenceWindowChunker';

export type ChunkingStrategyName = 'recursive' | 'markdown' | 'sentence-window';

const STRATEGY_FACTORIES: Record<ChunkingStrategyName, () => ChunkingStrategy> = {
  recursive: () => new RecursiveSplitterStrategy(),
  markdown: () => new MarkdownChunker(),
  'sentence-window': () => new SentenceWindowChunker(),
};

export function createChunkingStrategy(name: ChunkingStrategyName | string = 'recursive'): ChunkingStrategy {
  const key = name.trim().toLowerCase() as ChunkingStrategyName;
  const factory = STRATEGY_FACTORIES[key];
  if (!factory) {
    throw AppError.badRequest(
      `Unknown chunking strategy '${name}'. Supported strategies: ${Object.keys(STRATEGY_FACTORIES).join(', ')}`,
    );
  }
  return factory();
}

export function listChunkingStrategies(): ChunkingStrategyName[] {
  return Object.keys(STRATEGY_FACTORIES) as ChunkingStrategyName[];
}
