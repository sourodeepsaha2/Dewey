import { PoolClient } from 'pg';
import { ScoredChunk } from '@dewey/shared';

export interface HybridSearchParams {
  embedding: number[];
  queryText: string;
  topK: number;
  rrfK: number;
  filter?: Record<string, unknown> | null;
}

export interface IRetrievalRepository {
  hybridSearch(client: PoolClient, params: HybridSearchParams): Promise<ScoredChunk[]>;
}

export class RetrievalRepository implements IRetrievalRepository {
  async hybridSearch(client: PoolClient, params: HybridSearchParams): Promise<ScoredChunk[]> {
    const { embedding, queryText, topK, rrfK, filter } = params;
    const vectorStr = `[${embedding.join(',')}]`;
    const filterJson = filter && Object.keys(filter).length > 0 ? JSON.stringify(filter) : null;

    const query = `
      WITH vector_matches AS (
        SELECT
          c.id,
          ROW_NUMBER() OVER (ORDER BY c.embedding <=> $1::vector) AS rank
        FROM document_chunks c
        WHERE c.embedding IS NOT NULL
          AND ($5::jsonb IS NULL OR c.metadata @> $5::jsonb)
        ORDER BY c.embedding <=> $1::vector
        LIMIT $3::int * 2
      ),
      text_matches AS (
        SELECT
          c.id,
          ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.tsv, plainto_tsquery('english', $2::text)) DESC) AS rank
        FROM document_chunks c
        WHERE ($2::text IS NOT NULL AND $2::text <> '' AND c.tsv @@ plainto_tsquery('english', $2::text))
          AND ($5::jsonb IS NULL OR c.metadata @> $5::jsonb)
        ORDER BY ts_rank_cd(c.tsv, plainto_tsquery('english', $2::text)) DESC
        LIMIT $3::int * 2
      )
      SELECT
        c.id,
        c.document_id,
        d.title AS document_title,
        c.chunk_index,
        c.page_number,
        c.content,
        c.metadata,
        (COALESCE(1.0 / ($4::int + vm.rank), 0.0) + COALESCE(1.0 / ($4::int + tm.rank), 0.0))::FLOAT8 AS score
      FROM vector_matches vm
      FULL OUTER JOIN text_matches tm ON vm.id = tm.id
      JOIN document_chunks c ON c.id = COALESCE(vm.id, tm.id)
      JOIN documents d ON d.id = c.document_id
      ORDER BY score DESC
      LIMIT $3::int;
    `;

    const res = await client.query(query, [vectorStr, queryText, topK, rrfK, filterJson]);

    return res.rows.map(r => ({
      id: r.id as string,
      documentId: r.document_id as string,
      documentTitle: r.document_title as string,
      chunkIndex: r.chunk_index as number,
      pageNumber: r.page_number as number | null,
      content: r.content as string,
      metadata: (r.metadata ?? {}) as Record<string, unknown>,
      score: parseFloat(r.score as string) || 0,
    }));
  }
}
