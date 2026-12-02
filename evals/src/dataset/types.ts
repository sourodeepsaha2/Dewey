/**
 * Golden Dataset types for Dewey RAG evaluations.
 */

export interface CorpusDocument {
  id: string;
  title: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface GoldenQuestion {
  id: string;
  question: string;
  expectedDocumentIds: string[];
  expectedKeywords?: string[];
  referenceAnswer: string;
  category: string;
}

export interface GoldenDataset {
  corpus: CorpusDocument[];
  questions: GoldenQuestion[];
}
