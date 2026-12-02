import mammoth from 'mammoth';
import { IDocumentParser, ParsedDocument } from './types';

export class DocxParser implements IDocumentParser {
  public supports(mimeType: string): boolean {
    return (
      mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      mimeType === 'application/msword' ||
      mimeType.includes('docx') ||
      mimeType.includes('word')
    );
  }

  public async parse(buffer: Buffer, options?: { title?: string }): Promise<ParsedDocument> {
    const result = await mammoth.extractRawText({ buffer });
    const text = result.value.trim();

    return {
      title: options?.title,
      pages: [
        {
          pageNumber: 1,
          text,
        },
      ],
      metadata: {
        characterCount: text.length,
        warnings: result.messages.map(m => m.message),
      },
    };
  }
}
