export interface ScoredChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  pageNumber: number | null;
  content: string;
  metadata: Record<string, unknown>;
  score: number;
}

export interface Reranker {
  readonly name: string;
  rerank(query: string, chunks: ScoredChunk[], topK?: number): Promise<ScoredChunk[]>;
}
