import { MarkdownChunker } from './markdownChunker';

describe('MarkdownChunker', () => {
  const chunker = new MarkdownChunker();

  it('splits markdown content along heading boundaries and preserves heading metadata', async () => {
    const markdown = [
      '# Introduction',
      'Dewey is a multi-tenant RAG API platform.',
      '',
      '## Security',
      'Row-Level Security enforces strict tenant isolation.',
      '',
      '### API Keys',
      'API keys are SHA-256 hashed and verified using timing-safe comparison.',
    ].join('\n');

    const chunks = await chunker.chunk([{ pageNumber: 1, text: markdown }], {
      targetTokens: 200,
    });

    expect(chunks).toHaveLength(3);
    expect(chunks[0]?.metadata?.sectionHeading).toBe('Introduction');
    expect(chunks[1]?.metadata?.sectionHeading).toBe('Security');
    expect(chunks[2]?.metadata?.sectionHeading).toBe('API Keys');
    expect(chunks.map(c => c.chunkIndex)).toEqual([0, 1, 2]);
  });

  it('delegates oversized sections to RecursiveCharacterTextSplitter while keeping heading metadata', async () => {
    const longParagraph = 'PostgreSQL pgvector enables fast hybrid semantic search. '.repeat(60);
    const markdown = `# Architecture\n${longParagraph}`;

    const chunks = await chunker.chunk([{ pageNumber: 2, text: markdown }], {
      targetTokens: 100,
      overlapPercentage: 0.1,
    });

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.pageNumber).toBe(2);
      expect(chunk.metadata?.sectionHeading).toBe('Architecture');
      expect(chunk.tokenCount).toBeGreaterThan(0);
    }
  });

  it('handles content without headings gracefully', async () => {
    const chunks = await chunker.chunk([{ pageNumber: 1, text: 'Plain text without headers.' }]);

    expect(chunks).toHaveLength(1);
    expect(chunks[0]?.content).toBe('Plain text without headers.');
    expect(chunks[0]?.metadata).toEqual({});
  });
});
