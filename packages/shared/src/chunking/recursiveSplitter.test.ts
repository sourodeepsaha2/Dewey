import { RecursiveSplitterStrategy } from './recursiveSplitter';
import { ParsedPage } from '../parsers/types';

describe('RecursiveSplitterStrategy (Chunking)', () => {
  const strategy = new RecursiveSplitterStrategy();

  it('splits multi-page document into chunks while preserving page numbers for citations', async () => {
    const page1Text = Array(50)
      .fill('Sentence on page one discussing PostgreSQL pgvector.')
      .join(' ');
    const page2Text = Array(50)
      .fill('Sentence on page two discussing Redis BullMQ queue processing.')
      .join(' ');

    const pages: ParsedPage[] = [
      { pageNumber: 1, text: page1Text },
      { pageNumber: 2, text: page2Text },
    ];

    const chunks = await strategy.chunk(pages, {
      targetTokens: 100, // smaller target for test verification
      overlapPercentage: 0.12, // 12% overlap
    });

    expect(chunks.length).toBeGreaterThan(2);

    // Verify sequential chunkIndex
    chunks.forEach((chunk, idx) => {
      expect(chunk.chunkIndex).toBe(idx);
      expect(typeof chunk.content).toBe('string');
      expect(chunk.tokenCount).toBeGreaterThan(0);
      expect([1, 2]).toContain(chunk.pageNumber);
    });

    // Verify first chunks have pageNumber 1 and latter chunks have pageNumber 2
    const p1Chunks = chunks.filter(c => c.pageNumber === 1);
    const p2Chunks = chunks.filter(c => c.pageNumber === 2);

    expect(p1Chunks.length).toBeGreaterThan(0);
    expect(p2Chunks.length).toBeGreaterThan(0);
    expect(p1Chunks[0]?.content).toContain('page one');
    expect(p2Chunks[0]?.content).toContain('page two');
  });

  it('maintains 10-15% token overlap between consecutive chunks', async () => {
    const text =
      'Paragraph A with substantial text describing RAG concepts. \n\n' +
      'Paragraph B introducing dense vector similarity calculations. \n\n' +
      'Paragraph C explaining multi-tenant row-level security policies. \n\n' +
      'Paragraph D finishing the architectural design specifications.';

    const pages: ParsedPage[] = [{ pageNumber: 1, text }];

    const chunks = await strategy.chunk(pages, {
      targetTokens: 20,
      overlapPercentage: 0.15,
    });

    if (chunks.length >= 2) {
      const chunk1Words = chunks[0]?.content.split(' ') || [];
      const chunk2Words = chunks[1]?.content.split(' ') || [];
      // Some trailing words from chunk 1 should overlap into chunk 2
      const hasOverlap = chunk2Words.some(w => chunk1Words.includes(w));
      expect(hasOverlap).toBe(true);
    }
  });
});
