import * as cheerio from 'cheerio';
import { IDocumentParser, ParsedDocument } from './types';

export class UrlParser implements IDocumentParser {
  public supports(mimeType: string, url?: string): boolean {
    return (
      mimeType === 'text/html' || mimeType === 'application/xhtml+xml' || typeof url === 'string'
    );
  }

  public async parse(
    buffer: Buffer,
    options?: { url?: string; title?: string },
  ): Promise<ParsedDocument> {
    const html = buffer.toString('utf-8');
    const $ = cheerio.load(html);

    // 1. Remove non-content elements
    $('script, style, noscript, header, footer, nav, aside, iframe, svg, button').remove();

    // 2. Extract Title
    const extractedTitle =
      $('meta[property="og:title"]').attr('content') ||
      $('title').text().trim() ||
      $('h1').first().text().trim() ||
      options?.title ||
      options?.url ||
      'Web Document';

    // 3. Extract Readable Main Text
    const container =
      $('article').length > 0 ? $('article') : $('main').length > 0 ? $('main') : $('body');
    const paragraphs: string[] = [];

    container.find('h1, h2, h3, h4, p, li').each((_, el) => {
      const text = $(el).text().replace(/\s+/g, ' ').trim();
      if (text.length > 0) {
        paragraphs.push(text);
      }
    });

    const bodyText =
      paragraphs.length > 0
        ? paragraphs.join('\n\n')
        : container.text().replace(/\s+/g, ' ').trim();

    return {
      title: extractedTitle,
      pages: [
        {
          pageNumber: 1,
          text: bodyText,
        },
      ],
      metadata: {
        sourceUrl: options?.url,
        characterCount: bodyText.length,
      },
    };
  }
}
