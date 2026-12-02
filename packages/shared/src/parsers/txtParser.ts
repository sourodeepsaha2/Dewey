import { IDocumentParser, ParsedDocument } from './types';

export class TxtParser implements IDocumentParser {
  public supports(mimeType: string): boolean {
    return (
      mimeType.startsWith('text/') ||
      mimeType === 'application/json' ||
      mimeType === 'application/csv' ||
      mimeType === 'text/plain'
    );
  }

  public async parse(buffer: Buffer, options?: { title?: string }): Promise<ParsedDocument> {
    const rawText = buffer.toString('utf-8');
    return {
      title: options?.title,
      pages: [
        {
          pageNumber: 1,
          text: rawText,
        },
      ],
      metadata: {
        characterCount: rawText.length,
      },
    };
  }
}
