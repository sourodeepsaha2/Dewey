import { IDocumentParser, ParsedDocument } from './types';

/**
 * Parser for Markdown documents (`text/markdown`, `text/x-markdown`).
 * Extracts optional YAML-style frontmatter key-value metadata and derives
 * a document title from frontmatter `title` or the first H1 heading.
 */
export class MarkdownParser implements IDocumentParser {
  public supports(mimeType: string): boolean {
    const normalized = mimeType.toLowerCase().trim();
    return normalized === 'text/markdown' || normalized === 'text/x-markdown';
  }

  public async parse(buffer: Buffer, options?: { title?: string }): Promise<ParsedDocument> {
    const raw = buffer.toString('utf-8');
    const { metadata, body } = this.extractFrontmatter(raw);

    const headingMatch = body.match(/^#\s+(.+)$/m);
    const frontmatterTitle = typeof metadata.title === 'string' ? metadata.title : undefined;
    const derivedTitle =
      options?.title || frontmatterTitle || headingMatch?.[1]?.trim() || 'Untitled Markdown';

    return {
      title: derivedTitle,
      pages: [
        {
          pageNumber: 1,
          text: body.trim(),
        },
      ],
      metadata: {
        format: 'markdown',
        ...metadata,
      },
    };
  }

  private extractFrontmatter(raw: string): {
    metadata: Record<string, unknown>;
    body: string;
  } {
    const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    if (!match || !match[1]) {
      return { metadata: {}, body: raw };
    }

    const frontmatterBlock = match[1];
    const body = match[2] ?? '';
    const metadata: Record<string, unknown> = {};

    for (const line of frontmatterBlock.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx <= 0) continue;
      const key = line.slice(0, idx).trim();
      const value = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
      if (key && value) {
        metadata[key] = value;
      }
    }

    return { metadata, body };
  }
}
