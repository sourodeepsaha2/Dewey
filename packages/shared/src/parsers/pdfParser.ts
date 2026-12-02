import pdfParse from 'pdf-parse';
import { IDocumentParser, ParsedDocument, ParsedPage } from './types';

export class PdfParser implements IDocumentParser {
  public supports(mimeType: string): boolean {
    return (
      mimeType === 'application/pdf' || mimeType === 'application/x-pdf' || mimeType.includes('pdf')
    );
  }

  public async parse(buffer: Buffer, options?: { title?: string }): Promise<ParsedDocument> {
    const pages: ParsedPage[] = [];
    let pageCounter = 1;

    interface TextItem {
      str: string;
      transform: number[];
    }

    interface TextContent {
      items: TextItem[];
    }

    interface PageData {
      pageIndex?: number;
      pageNumber?: number;
      getTextContent(opts: {
        normalizeWhitespace: boolean;
        disableCombineTextItems: boolean;
      }): Promise<TextContent>;
    }

    const renderPage = async (pageData: PageData): Promise<string> => {
      const textContent = await pageData.getTextContent({
        normalizeWhitespace: true,
        disableCombineTextItems: false,
      });

      let lastY: number | undefined;
      let text = '';

      for (const item of textContent.items) {
        if (lastY === undefined || lastY === item.transform[5]) {
          text += item.str;
        } else {
          text += '\n' + item.str;
        }
        lastY = item.transform[5];
      }

      const pageNum =
        typeof pageData.pageNumber === 'number'
          ? pageData.pageNumber
          : typeof pageData.pageIndex === 'number'
            ? pageData.pageIndex + 1
            : pageCounter++;

      pages.push({ pageNumber: pageNum, text: text.trim() });
      return text;
    };

    const data = await pdfParse(buffer, {
      pagerender: renderPage,
    });

    // If pagerender didn't collect pages (e.g. single page or fallback), fallback to data.text
    if (pages.length === 0 && data.text) {
      pages.push({ pageNumber: 1, text: data.text.trim() });
    }

    return {
      title: options?.title || data.info?.Title || undefined,
      pages,
      metadata: {
        pageCount: data.numpages || pages.length,
        author: data.info?.Author,
        producer: data.info?.Producer,
      },
    };
  }
}
