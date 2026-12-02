import crypto from 'crypto';
import { IDocumentsRepository, DocumentsRepository } from './documents.repository';
import { CreateDocumentResponse, DocumentStatusResponse } from './documents.schemas';
import { withTenant, uploadFile, enqueueIngestionJob, AppError } from '@dewey/shared';

export class DocumentsService {
  constructor(private readonly docsRepo: IDocumentsRepository = new DocumentsRepository()) {}

  public async uploadDocument(
    orgId: string,
    file?: Express.Multer.File,
    body?: { url?: string; title?: string; content?: string },
  ): Promise<CreateDocumentResponse> {
    if (!file && !body?.url && !body?.content) {
      throw AppError.badRequest('Either file upload, URL, or content must be provided');
    }

    let buffer: Buffer;
    let mimeType: string;
    let title: string;
    let sourceUri: string | undefined;

    if (file) {
      buffer = file.buffer;
      mimeType = file.mimetype || 'application/octet-stream';
      title = body?.title || file.originalname;
    } else if (body?.url) {
      sourceUri = body.url;
      title = body?.title || body.url;
      try {
        const resp = await fetch(body.url);
        if (!resp.ok) {
          throw new Error(`Failed to fetch URL: ${resp.statusText}`);
        }
        buffer = Buffer.from(await resp.arrayBuffer());
        mimeType = resp.headers.get('content-type')?.split(';')[0] || 'text/html';
      } catch (err) {
        throw AppError.badRequest(`Could not retrieve content from URL: ${(err as Error).message}`);
      }
    } else {
      buffer = Buffer.from(body?.content || '', 'utf-8');
      mimeType = 'text/plain';
      title = body?.title || 'Untitled Document';
    }

    // 1. Compute SHA-256 Content Hash
    const contentHash = crypto.createHash('sha256').update(buffer).digest('hex');

    // 2. Process inside Tenant boundary
    let isDuplicate = false;
    let documentId: string;
    let docTitle: string;
    let docStatus: string;
    let jobId: string | undefined;

    await withTenant(orgId, async client => {
      // 2a. Check if document with this (org_id, content_hash) already exists
      const existing = await this.docsRepo.findDocumentByContentHash(orgId, contentHash, client);
      if (existing) {
        isDuplicate = true;
        documentId = existing.id;
        docTitle = existing.title;
        docStatus = existing.status;
        return;
      }

      // 2b. Enforce Plan Limits (max_documents) before enqueueing
      const docCount = await this.docsRepo.countOrgDocuments(orgId, client);
      const planLimit = await this.docsRepo.getOrgPlanLimit(orgId, client);

      if (docCount >= planLimit) {
        throw AppError.badRequest(
          `Plan limit exceeded: maximum ${planLimit} documents allowed for your organization`,
        );
      }

      // 2c. Store file in S3/MinIO
      const storageKey = `${orgId}/${contentHash}`;
      await uploadFile({
        key: storageKey,
        body: buffer,
        contentType: mimeType,
      });

      // 2d. Insert document record and ingestion job record
      const doc = await this.docsRepo.createDocument(
        {
          orgId,
          title,
          contentHash,
          mimeType,
          fileSize: buffer.length,
          storageKey,
          sourceUri,
        },
        client,
      );

      const job = await this.docsRepo.createIngestionJob(
        {
          orgId,
          documentId: doc.id,
        },
        client,
      );

      documentId = doc.id;
      docTitle = doc.title;
      docStatus = doc.status;
      jobId = job.id;
    });

    if (isDuplicate) {
      return {
        id: documentId!,
        orgId,
        title: docTitle!,
        status: docStatus!,
        isDuplicate: true,
      };
    }

    // 3. Enqueue Ingestion Pipeline Job in BullMQ
    if (jobId) {
      const storageKey = `${orgId}/${contentHash}`;
      await enqueueIngestionJob({
        jobId,
        documentId: documentId!,
        orgId,
        storageKey,
        mimeType,
        sourceUri,
        title: docTitle!,
      });
    }

    return {
      id: documentId!,
      orgId,
      title: docTitle!,
      status: 'queued',
      isDuplicate: false,
      jobId,
    };
  }

  public async getDocumentStatus(
    orgId: string,
    documentId: string,
  ): Promise<DocumentStatusResponse> {
    return withTenant(orgId, async client => {
      const record = await this.docsRepo.getDocumentStatus(orgId, documentId, client);
      if (!record) {
        throw AppError.notFound('Document not found');
      }

      return {
        id: record.id,
        orgId: record.org_id,
        title: record.title,
        status: record.status,
        stage: record.stage,
        progress: record.progress,
        errorMessage: record.error_message,
        contentHash: record.content_hash,
        createdAt: record.created_at,
        updatedAt: record.updated_at,
      };
    });
  }

  public async replayJob(
    orgId: string,
    documentId: string,
  ): Promise<{ success: boolean; jobId: string }> {
    let replayedJob: {
      id: string;
      storageKey: string;
      mimeType: string;
      sourceUri?: string;
      title: string;
    } | null = null;

    await withTenant(orgId, async client => {
      const doc = await this.docsRepo.findDocumentById(orgId, documentId, client);
      if (!doc) {
        throw AppError.notFound('Document not found');
      }

      const job = await this.docsRepo.resetJobForReplay(orgId, documentId, client);
      if (!job) {
        throw AppError.notFound('Ingestion job for document not found');
      }

      replayedJob = {
        id: job.id,
        storageKey: doc.storage_key || `${orgId}/${doc.content_hash}`,
        mimeType: doc.mime_type || 'text/plain',
        sourceUri: doc.source_uri || undefined,
        title: doc.title,
      };
    });

    if (replayedJob) {
      const jobData = replayedJob as {
        id: string;
        storageKey: string;
        mimeType: string;
        sourceUri?: string;
        title: string;
      };
      await enqueueIngestionJob({
        jobId: jobData.id,
        documentId,
        orgId,
        storageKey: jobData.storageKey,
        mimeType: jobData.mimeType,
        sourceUri: jobData.sourceUri,
        title: jobData.title,
      });
    }

    return { success: true, jobId: (replayedJob as unknown as { id: string })?.id || '' };
  }

  public async listDocuments(orgId: string) {
    return withTenant(orgId, async client => {
      const docs = await this.docsRepo.listDocuments(orgId, client);
      return docs.map(d => ({
        id: d.id,
        orgId: d.org_id,
        title: d.title,
        status: d.status,
        createdAt: d.created_at,
      }));
    });
  }
}
