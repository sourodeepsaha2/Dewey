export interface ParsedPage {
  pageNumber: number;
  text: string;
}

export interface ParsedDocument {
  title?: string;
  pages: ParsedPage[];
  metadata?: Record<string, unknown>;
}

export interface IDocumentParser {
  supports(mimeType: string, url?: string): boolean;
  parse(buffer: Buffer, options?: { url?: string; title?: string }): Promise<ParsedDocument>;
}
