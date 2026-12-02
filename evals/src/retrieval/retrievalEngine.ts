import { CorpusDocument } from '../dataset/types';
import { SemanticFeatureEmbeddingProvider } from './semanticEmbedding';
import { RecursiveSplitterStrategy, EmbeddingProvider } from '@dewey/shared';

export interface IndexedChunk {
  id: string;
  documentId: string;
  documentTitle: string;
  chunkIndex: number;
  content: string;
  embedding: number[];
  termFrequencies: Map<string, number>;
  totalTerms: number;
}

export interface RetrievalResult {
  chunk: IndexedChunk;
  score: number;
  rank: number;
}

export type RetrievalMode = 'vector' | 'keyword' | 'hybrid';

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const valA = a[i]!;
    const valB = b[i]!;
    dotProduct += valA * valB;
    normA += valA * valA;
    normB += valB * valB;
  }
  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

function tokenize(text: string): string[] {
  const stopWords = new Set([
    'the',
    'and',
    'with',
    'from',
    'that',
    'this',
    'into',
    'for',
    'are',
    'was',
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !stopWords.has(w));
}

export interface IndexOptions {
  targetTokens?: number;
  overlapPercentage?: number;
  embeddingProvider?: EmbeddingProvider;
}

export class EvaluationRetrievalEngine {
  private chunks: IndexedChunk[] = [];
  private docFrequency: Map<string, number> = new Map();
  private totalDocs = 0;
  private embeddingProvider: EmbeddingProvider;

  constructor(embeddingProvider?: EmbeddingProvider) {
    this.embeddingProvider = embeddingProvider ?? new SemanticFeatureEmbeddingProvider();
  }

  async buildIndex(corpus: CorpusDocument[], options: IndexOptions = {}): Promise<void> {
    const splitter = new RecursiveSplitterStrategy();
    const targetTokens = options.targetTokens ?? 500;
    const overlapPercentage = options.overlapPercentage ?? 0.12;

    this.chunks = [];
    this.docFrequency.clear();

    const rawChunkData: Array<{
      documentId: string;
      documentTitle: string;
      chunkIndex: number;
      content: string;
    }> = [];

    // 1. Chunk all corpus documents
    for (const doc of corpus) {
      const docChunks = await splitter.chunk([{ pageNumber: 1, text: doc.content }], {
        targetTokens,
        overlapPercentage,
      });

      for (let i = 0; i < docChunks.length; i++) {
        const c = docChunks[i]!;
        rawChunkData.push({
          documentId: doc.id,
          documentTitle: doc.title,
          chunkIndex: i,
          content: c.content,
        });
      }
    }

    this.totalDocs = rawChunkData.length;

    // 2. Compute embeddings in batch
    const texts = rawChunkData.map(c => c.content);
    const embeddings = await this.embeddingProvider.embedBatch(texts);

    // 3. Construct indexed chunks and build term frequencies
    for (let i = 0; i < rawChunkData.length; i++) {
      const raw = rawChunkData[i]!;
      const embedding = embeddings[i] ?? new Array(this.embeddingProvider.dimension).fill(0.01);
      const terms = tokenize(raw.content);

      const tf = new Map<string, number>();
      const seenInThisDoc = new Set<string>();

      for (const term of terms) {
        tf.set(term, (tf.get(term) ?? 0) + 1);
        seenInThisDoc.add(term);
      }

      for (const term of seenInThisDoc) {
        this.docFrequency.set(term, (this.docFrequency.get(term) ?? 0) + 1);
      }

      this.chunks.push({
        id: `chunk-${raw.documentId}-${raw.chunkIndex}`,
        documentId: raw.documentId,
        documentTitle: raw.documentTitle,
        chunkIndex: raw.chunkIndex,
        content: raw.content,
        embedding,
        termFrequencies: tf,
        totalTerms: terms.length,
      });
    }
  }

  async search(
    queryText: string,
    mode: RetrievalMode = 'hybrid',
    topK = 5,
    rrfK = 60,
  ): Promise<RetrievalResult[]> {
    if (mode === 'vector') {
      return this.searchVector(queryText, topK);
    }
    if (mode === 'keyword') {
      return this.searchKeyword(queryText, topK);
    }
    return this.searchHybrid(queryText, topK, rrfK);
  }

  async searchVector(queryText: string, topK = 5): Promise<RetrievalResult[]> {
    const [queryEmbedding] = await this.embeddingProvider.embedBatch([queryText]);
    if (!queryEmbedding) return [];

    const scored = this.chunks.map(chunk => ({
      chunk,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
      rank: 0,
    }));

    scored.sort((a, b) => b.score - a.score);

    return scored.slice(0, topK).map((item, idx) => ({
      ...item,
      rank: idx + 1,
    }));
  }

  searchKeyword(queryText: string, topK = 5): Promise<RetrievalResult[]> {
    const queryTerms = tokenize(queryText);
    if (queryTerms.length === 0) return Promise.resolve([]);

    // BM25 parameters
    const k1 = 1.2;
    const b = 0.75;
    const avgDocLen =
      this.chunks.reduce((acc, c) => acc + c.totalTerms, 0) / Math.max(1, this.chunks.length);

    const scored = this.chunks.map(chunk => {
      let bm25Score = 0;

      for (const term of queryTerms) {
        const tf = chunk.termFrequencies.get(term) ?? 0;
        if (tf === 0) continue;

        const df = this.docFrequency.get(term) ?? 0;
        const idf = Math.log((this.totalDocs - df + 0.5) / (df + 0.5) + 1.0);
        const tfComponent =
          (tf * (k1 + 1)) / (tf + k1 * (1 - b + b * (chunk.totalTerms / avgDocLen)));

        bm25Score += idf * tfComponent;
      }

      return {
        chunk,
        score: bm25Score,
        rank: 0,
      };
    });

    scored.sort((a, b) => b.score - a.score);

    return Promise.resolve(
      scored.slice(0, topK).map((item, idx) => ({
        ...item,
        rank: idx + 1,
      })),
    );
  }

  async searchHybrid(queryText: string, topK = 5, rrfK = 60): Promise<RetrievalResult[]> {
    const vectorCandidates = await this.searchVector(queryText, topK * 2);
    const keywordCandidates = await this.searchKeyword(queryText, topK * 2);

    const rrfScores = new Map<string, { chunk: IndexedChunk; score: number }>();

    // Add vector ranks
    for (let i = 0; i < vectorCandidates.length; i++) {
      const item = vectorCandidates[i]!;
      const rrfContribution = 1.0 / (rrfK + (i + 1));
      rrfScores.set(item.chunk.id, {
        chunk: item.chunk,
        score: rrfContribution,
      });
    }

    // Add keyword ranks
    for (let i = 0; i < keywordCandidates.length; i++) {
      const item = keywordCandidates[i]!;
      const rrfContribution = 1.0 / (rrfK + (i + 1));
      const existing = rrfScores.get(item.chunk.id);
      if (existing) {
        existing.score += rrfContribution;
      } else {
        rrfScores.set(item.chunk.id, {
          chunk: item.chunk,
          score: rrfContribution,
        });
      }
    }

    const merged = Array.from(rrfScores.values()).sort((a, b) => b.score - a.score);

    return merged.slice(0, topK).map((item, idx) => ({
      chunk: item.chunk,
      score: Math.round(item.score * 10000) / 10000,
      rank: idx + 1,
    }));
  }
}
