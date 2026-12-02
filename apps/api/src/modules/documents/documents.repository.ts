import { PoolClient } from 'pg';

export interface DocumentDbRecord {
  id: string;
  org_id: string;
  title: string;
  source_uri: string | null;
  content_hash: string | null;
  mime_type: string | null;
  file_size: number | null;
  storage_key: string | null;
  metadata: Record<string, unknown>;
  status: string;
  error_message: string | null;
  created_at: string;
  updated_at: string;
}

export interface IngestionJobDbRecord {
  id: string;
  org_id: string;
  document_id: string;
  status: string;
  stage: string;
  progress: number;
  error_message: string | null;
  retry_count: number;
  max_retries: number;
  created_at: string;
  updated_at: string;
}

export interface DocumentStatusRecord {
  id: string;
  org_id: string;
  title: string;
  status: string;
  stage: string;
  progress: number;
  error_message: string | null;
  content_hash: string | null;
  created_at: string;
  updated_at: string;
}

export interface IDocumentsRepository {
  countOrgDocuments(orgId: string, client: PoolClient): Promise<number>;
  getOrgPlanLimit(orgId: string, client: PoolClient): Promise<number>;
  findDocumentByContentHash(
    orgId: string,
    contentHash: string,
    client: PoolClient,
  ): Promise<DocumentDbRecord | null>;
  findDocumentById(orgId: string, id: string, client: PoolClient): Promise<DocumentDbRecord | null>;
  createDocument(
    data: {
      orgId: string;
      title: string;
      contentHash: string;
      mimeType: string;
      fileSize?: number;
      storageKey?: string;
      sourceUri?: string;
    },
    client: PoolClient,
  ): Promise<DocumentDbRecord>;
  createIngestionJob(
    data: { orgId: string; documentId: string },
    client: PoolClient,
  ): Promise<IngestionJobDbRecord>;
  getDocumentStatus(
    orgId: string,
    documentId: string,
    client: PoolClient,
  ): Promise<DocumentStatusRecord | null>;
  resetJobForReplay(
    orgId: string,
    documentId: string,
    client: PoolClient,
  ): Promise<IngestionJobDbRecord | null>;
  listDocuments(orgId: string, client: PoolClient): Promise<DocumentDbRecord[]>;
}

export class DocumentsRepository implements IDocumentsRepository {
  public async countOrgDocuments(orgId: string, client: PoolClient): Promise<number> {
    const res = await client.query<{ count: string }>(
      'SELECT COUNT(*)::text AS count FROM documents WHERE org_id = $1',
      [orgId],
    );
    return parseInt(res.rows[0]?.count || '0', 10);
  }

  public async getOrgPlanLimit(orgId: string, client: PoolClient): Promise<number> {
    const res = await client.query<{ max_documents: number }>(
      'SELECT max_documents FROM organizations WHERE id = $1',
      [orgId],
    );
    return res.rows[0]?.max_documents ?? 100;
  }

  public async findDocumentByContentHash(
    orgId: string,
    contentHash: string,
    client: PoolClient,
  ): Promise<DocumentDbRecord | null> {
    const res = await client.query<DocumentDbRecord>(
      `SELECT id, org_id, title, source_uri, content_hash, mime_type, file_size, storage_key, metadata, status, error_message, created_at, updated_at
       FROM documents
       WHERE org_id = $1 AND content_hash = $2`,
      [orgId, contentHash],
    );
    return res.rows[0] ?? null;
  }

  public async findDocumentById(
    orgId: string,
    id: string,
    client: PoolClient,
  ): Promise<DocumentDbRecord | null> {
    const res = await client.query<DocumentDbRecord>(
      `SELECT id, org_id, title, source_uri, content_hash, mime_type, file_size, storage_key, metadata, status, error_message, created_at, updated_at
       FROM documents
       WHERE id = $1 AND org_id = $2`,
      [id, orgId],
    );
    return res.rows[0] ?? null;
  }

  public async createDocument(
    data: {
      orgId: string;
      title: string;
      contentHash: string;
      mimeType: string;
      fileSize?: number;
      storageKey?: string;
      sourceUri?: string;
    },
    client: PoolClient,
  ): Promise<DocumentDbRecord> {
    const res = await client.query<DocumentDbRecord>(
      `INSERT INTO documents (
         org_id, title, content_hash, mime_type, file_size, storage_key, source_uri, status
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'pending')
       RETURNING id, org_id, title, source_uri, content_hash, mime_type, file_size, storage_key, metadata, status, error_message, created_at, updated_at`,
      [
        data.orgId,
        data.title,
        data.contentHash,
        data.mimeType,
        data.fileSize ?? null,
        data.storageKey ?? null,
        data.sourceUri ?? null,
      ],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Failed to create document record');
    return row;
  }

  public async createIngestionJob(
    data: { orgId: string; documentId: string },
    client: PoolClient,
  ): Promise<IngestionJobDbRecord> {
    const res = await client.query<IngestionJobDbRecord>(
      `INSERT INTO ingestion_jobs (org_id, document_id, status, stage, progress)
       VALUES ($1, $2, 'queued', 'parse', 0)
       RETURNING id, org_id, document_id, status, stage, progress, error_message, retry_count, max_retries, created_at, updated_at`,
      [data.orgId, data.documentId],
    );
    const row = res.rows[0];
    if (!row) throw new Error('Failed to create ingestion job record');
    return row;
  }

  public async getDocumentStatus(
    orgId: string,
    documentId: string,
    client: PoolClient,
  ): Promise<DocumentStatusRecord | null> {
    const res = await client.query<DocumentStatusRecord>(
      `SELECT
         d.id,
         d.org_id,
         d.title,
         d.status,
         COALESCE(j.stage, 'completed') AS stage,
         COALESCE(j.progress, 100) AS progress,
         COALESCE(j.error_message, d.error_message) AS error_message,
         d.content_hash,
         d.created_at,
         d.updated_at
       FROM documents d
       LEFT JOIN (
         SELECT DISTINCT ON (document_id) document_id, stage, progress, error_message, status
         FROM ingestion_jobs
         ORDER BY document_id, created_at DESC
       ) j ON j.document_id = d.id
       WHERE d.id = $1 AND d.org_id = $2`,
      [documentId, orgId],
    );
    return res.rows[0] ?? null;
  }

  public async resetJobForReplay(
    orgId: string,
    documentId: string,
    client: PoolClient,
  ): Promise<IngestionJobDbRecord | null> {
    // Reset document
    await client.query(
      `UPDATE documents
       SET status = 'pending', error_message = NULL, updated_at = NOW()
       WHERE id = $1 AND org_id = $2`,
      [documentId, orgId],
    );

    // Reset or recreate job
    const res = await client.query<IngestionJobDbRecord>(
      `UPDATE ingestion_jobs
       SET status = 'queued',
           stage = 'parse',
           progress = 0,
           error_message = NULL,
           retry_count = 0,
           updated_at = NOW()
       WHERE document_id = $1 AND org_id = $2
       RETURNING id, org_id, document_id, status, stage, progress, error_message, retry_count, max_retries, created_at, updated_at`,
      [documentId, orgId],
    );

    return res.rows[0] ?? null;
  }

  public async listDocuments(orgId: string, client: PoolClient): Promise<DocumentDbRecord[]> {
    const res = await client.query<DocumentDbRecord>(
      `SELECT id, org_id, title, source_uri, content_hash, mime_type, file_size, storage_key, metadata, status, error_message, created_at, updated_at
       FROM documents
       WHERE org_id = $1
       ORDER BY created_at DESC`,
      [orgId],
    );
    return res.rows;
  }
}
