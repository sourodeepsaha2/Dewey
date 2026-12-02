import { TxtParser } from './txtParser';
import { UrlParser } from './urlParser';
import { defaultParserRegistry } from './registry';

describe('Document Parsers', () => {
  describe('TxtParser', () => {
    const parser = new TxtParser();

    it('supports text/plain and application/json', () => {
      expect(parser.supports('text/plain')).toBe(true);
      expect(parser.supports('application/json')).toBe(true);
      expect(parser.supports('application/pdf')).toBe(false);
    });

    it('parses plain text buffer and records page number 1', async () => {
      const buffer = Buffer.from('Dewey: Production-grade RAG platform.', 'utf-8');
      const doc = await parser.parse(buffer, { title: 'Dewey Readme' });

      expect(doc.title).toBe('Dewey Readme');
      expect(doc.pages).toHaveLength(1);
      expect(doc.pages[0]?.pageNumber).toBe(1);
      expect(doc.pages[0]?.text).toContain('Dewey: Production-grade RAG platform.');
    });
  });

  describe('UrlParser', () => {
    const parser = new UrlParser();

    it('supports text/html and url sources', () => {
      expect(parser.supports('text/html')).toBe(true);
      expect(parser.supports('', 'https://example.com/article')).toBe(true);
    });

    it('strips non-content scripts, styles, nav, and extracts clean article text and title', async () => {
      const html = `
        <!DOCTYPE html>
        <html>
          <head>
            <title>Deep Dive into RAG Architectures</title>
            <style>body { font-size: 14px; }</style>
            <script>alert("tracker");</script>
          </head>
          <body>
            <header><nav><a href="/">Home</a></nav></header>
            <article>
              <h1>Deep Dive into RAG Architectures</h1>
              <p>Retrieval-Augmented Generation blends search with generative AI.</p>
              <p>Vector databases index dense semantic embeddings.</p>
            </article>
            <footer>Copyright 2026</footer>
          </body>
        </html>
      `;

      const doc = await parser.parse(Buffer.from(html, 'utf-8'));

      expect(doc.title).toBe('Deep Dive into RAG Architectures');
      expect(doc.pages).toHaveLength(1);
      const text = doc.pages[0]?.text || '';
      expect(text).toContain('Retrieval-Augmented Generation blends search with generative AI.');
      expect(text).toContain('Vector databases index dense semantic embeddings.');
      expect(text).not.toContain('alert("tracker")');
      expect(text).not.toContain('Copyright 2026');
    });
  });

  describe('ParserRegistry', () => {
    it('resolves appropriate parser for mimeType or throws AppError for unsupported formats', () => {
      const txtParser = defaultParserRegistry.getParser('text/plain');
      expect(txtParser).toBeInstanceOf(TxtParser);

      const urlParser = defaultParserRegistry.getParser('text/html');
      expect(urlParser).toBeInstanceOf(UrlParser);

      expect(() => defaultParserRegistry.getParser('video/mp4')).toThrow(
        "Unsupported document format: 'video/mp4'",
      );
    });
  });
});
