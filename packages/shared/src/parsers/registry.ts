import { IDocumentParser } from './types';
import { TxtParser } from './txtParser';
import { MarkdownParser } from './markdownParser';
import { PdfParser } from './pdfParser';
import { DocxParser } from './docxParser';
import { UrlParser } from './urlParser';
import { AppError } from '../errors/AppError';

export class ParserRegistry {
  private parsers: IDocumentParser[] = [
    new PdfParser(),
    new DocxParser(),
    new UrlParser(),
    new MarkdownParser(),
    new TxtParser(),
  ];

  public getParser(mimeType: string, url?: string): IDocumentParser {
    const parser = this.parsers.find(p => p.supports(mimeType, url));
    if (!parser) {
      throw AppError.badRequest(`Unsupported document format: '${mimeType}'`);
    }
    return parser;
  }
}

export const defaultParserRegistry = new ParserRegistry();
