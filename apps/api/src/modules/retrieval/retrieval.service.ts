import { IRetrievalRepository, RetrievalRepository } from './retrieval.repository';
import {
  withTenant,
  EmbeddingProvider,
  getEmbeddingProvider,
  ScoredChunk,
  Reranker,
  getReranker,
  getConfig,
  logger,
  traceRetrieval,
  traceRerank,
  getMetricsService,
} from '@dewey/shared';

export interface RetrievalSearchOptions {
  queryText: string;
  topK?: number;
  rrfK?: number;
  filter?: Record<string, unknown> | null;
  rerankerType?: string;
}

export class RetrievalService {
  constructor(
    private readonly repository: IRetrievalRepository = new RetrievalRepository(),
    private readonly embeddingProvider: EmbeddingProvider = getEmbeddingProvider(),
    private readonly reranker?: Reranker,
  ) {}

  async search(orgId: string, options: RetrievalSearchOptions): Promise<ScoredChunk[]> {
    const config = getConfig();
    const topK = options.topK ?? config.RETRIEVAL_TOP_K;
    const rrfK = options.rrfK ?? config.RRF_K;
    const startHr = process.hrtime();

    return traceRetrieval(
      {
        orgId,
        query: options.queryText,
        topK,
        rrfK,
        filters: options.filter ?? undefined,
      },
      async span => {
        // 1. Embed user query using EmbeddingProvider
        const [embedding] = await this.embeddingProvider.embedBatch([options.queryText]);
        if (!embedding || embedding.length === 0) {
          throw new Error('Failed to generate query embedding');
        }

        // 2. Execute Reciprocal Rank Fusion hybrid search inside tenant RLS transaction boundary
        const chunks = await withTenant(orgId, async client => {
          return this.repository.hybridSearch(client, {
            embedding,
            queryText: options.queryText,
            topK: options.rerankerType && options.rerankerType !== 'noop' ? topK * 2 : topK,
            rrfK,
            filter: options.filter,
          });
        });

        span.setAttribute('rag.retrieved_count', chunks.length);

        // 3. Optional reranking step behind Reranker interface
        const activeReranker = options.rerankerType ? getReranker(options.rerankerType) : this.reranker;

        let finalChunks = chunks;
        if (activeReranker && chunks.length > 0) {
          finalChunks = await traceRerank(
            { candidateCount: chunks.length, model: options.rerankerType },
            async () => activeReranker.rerank(options.queryText, chunks, topK),
          );
        }

        span.setAttribute('rag.final_count', finalChunks.length);

        const diff = process.hrtime(startHr);
        const durationSec = diff[0] + diff[1] / 1e9;
        getMetricsService().recordRetrieval('hybrid_rrf', durationSec);

        logger.debug(
          {
            orgId,
            retrievedCount: chunks.length,
            finalCount: finalChunks.length,
            durationSeconds: durationSec,
          },
          'Hybrid retrieval executed',
        );

        return finalChunks;
      },
    );
  }
}
