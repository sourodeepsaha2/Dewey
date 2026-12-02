import { MigrationBuilder } from 'node-pg-migrate';

export async function up(pgm: MigrationBuilder): Promise<void> {
  // 1. Add tsv tsvector generated column if not exists
  pgm.sql(`
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_name = 'document_chunks' AND column_name = 'tsv'
      ) THEN
        ALTER TABLE document_chunks ADD COLUMN tsv tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED;
      END IF;
    END
    $$;
  `);

  // 2. Add GIN index for full text search and HNSW index for vector cosine distance
  pgm.sql(`
    CREATE INDEX IF NOT EXISTS idx_chunks_tsv ON document_chunks USING gin(tsv);
    CREATE INDEX IF NOT EXISTS idx_chunks_embedding ON document_chunks USING hnsw (embedding vector_cosine_ops);
  `);

  // 3. Create hybrid_search SQL function
  pgm.sql(`
    CREATE OR REPLACE FUNCTION hybrid_search(
      query_embedding vector(1536),
      query_text TEXT,
      match_count INT DEFAULT 10,
      rrf_k INT DEFAULT 60,
      metadata_filter JSONB DEFAULT NULL
    )
    RETURNS TABLE (
      id UUID,
      document_id UUID,
      document_title VARCHAR(255),
      chunk_index INT,
      page_number INT,
      content TEXT,
      metadata JSONB,
      score FLOAT8
    )
    LANGUAGE sql
    STABLE
    AS $$
      WITH vector_matches AS (
        SELECT
          c.id,
          ROW_NUMBER() OVER (ORDER BY c.embedding <=> query_embedding) AS rank
        FROM document_chunks c
        WHERE c.embedding IS NOT NULL
          AND (metadata_filter IS NULL OR c.metadata @> metadata_filter)
        ORDER BY c.embedding <=> query_embedding
        LIMIT match_count * 2
      ),
      text_matches AS (
        SELECT
          c.id,
          ROW_NUMBER() OVER (ORDER BY ts_rank_cd(c.tsv, plainto_tsquery('english', query_text)) DESC) AS rank
        FROM document_chunks c
        WHERE (query_text IS NOT NULL AND query_text <> '' AND c.tsv @@ plainto_tsquery('english', query_text))
          AND (metadata_filter IS NULL OR c.metadata @> metadata_filter)
        ORDER BY ts_rank_cd(c.tsv, plainto_tsquery('english', query_text)) DESC
        LIMIT match_count * 2
      )
      SELECT
        c.id,
        c.document_id,
        d.title AS document_title,
        c.chunk_index,
        c.page_number,
        c.content,
        c.metadata,
        (COALESCE(1.0 / (rrf_k + vm.rank), 0.0) + COALESCE(1.0 / (rrf_k + tm.rank), 0.0))::FLOAT8 AS score
      FROM vector_matches vm
      FULL OUTER JOIN text_matches tm ON vm.id = tm.id
      JOIN document_chunks c ON c.id = COALESCE(vm.id, tm.id)
      JOIN documents d ON d.id = c.document_id
      ORDER BY score DESC
      LIMIT match_count;
    $$;
  `);

  // 4. Grant execute on hybrid_search to rag_app
  pgm.sql(`
    GRANT EXECUTE ON FUNCTION hybrid_search(vector(1536), TEXT, INT, INT, JSONB) TO rag_app;
  `);
}

export async function down(pgm: MigrationBuilder): Promise<void> {
  pgm.sql(`
    DROP FUNCTION IF EXISTS hybrid_search(vector(1536), TEXT, INT, INT, JSONB);
    DROP INDEX IF EXISTS idx_chunks_embedding;
    DROP INDEX IF EXISTS idx_chunks_tsv;
    ALTER TABLE document_chunks DROP COLUMN IF EXISTS tsv;
  `);
}
