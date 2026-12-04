import { MarkdownParser } from './markdownParser';
import { defaultParserRegistry } from './registry';

describe('MarkdownParser', () => {
  const parser = new MarkdownParser();

  it('supports text/markdown and text/x-markdown mime types', () => {
    expect(parser.supports('text/markdown')).toBe(true);
    expect(parser.supports('text/x-markdown')).toBe(true);
    expect(parser.supports('text/plain')).toBe(false);
    expect(defaultParserRegistry.getParser('text/markdown')).toBeInstanceOf(MarkdownParser);
  });

  it('extracts YAML frontmatter metadata and strips it from body text', async () => {
    const content = [
      '---',
      'title: "Dewey Runbook"',
      'author: Platform Team',
      'category: ops',
      '---',
      '',
      '# Operations Guide',
      'Always verify /ready before shifting traffic.',
    ].join('\n');

    const result = await parser.parse(Buffer.from(content, 'utf-8'));

    expect(result.title).toBe('Dewey Runbook');
    expect(result.metadata).toEqual({
      format: 'markdown',
      title: 'Dewey Runbook',
      author: 'Platform Team',
      category: 'ops',
    });
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]?.text).toContain('# Operations Guide');
    expect(result.pages[0]?.text).not.toContain('author: Platform Team');
  });

  it('derives title from first H1 heading when frontmatter is absent', async () => {
    const result = await parser.parse(Buffer.from('# Vector Indexing\nUse HNSW indexes.', 'utf-8'));
    expect(result.title).toBe('Vector Indexing');
    expect(result.pages[0]?.pageNumber).toBe(1);
  });
});
