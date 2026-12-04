import { createChunkingStrategy, listChunkingStrategies } from './factory';

describe('createChunkingStrategy', () => {
  it('returns the expected chunking strategy for each registered name', () => {
    expect(createChunkingStrategy('recursive').name).toBe('recursive_character_splitter');
    expect(createChunkingStrategy('markdown').name).toBe('markdown-heading-splitter');
    expect(createChunkingStrategy('sentence-window').name).toBe('sentence-window-splitter');
  });

  it('defaults to recursive strategy when called with no arguments', () => {
    expect(createChunkingStrategy().name).toBe('recursive_character_splitter');
  });

  it('throws a 400 AppError for unknown strategies', () => {
    expect(() => createChunkingStrategy('unknown-strategy')).toThrow(
      /Unknown chunking strategy/i,
    );
  });

  it('lists all available strategies', () => {
    expect(listChunkingStrategies()).toEqual(['recursive', 'markdown', 'sentence-window']);
  });
});
