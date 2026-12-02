import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
  CreateBucketCommand,
} from '@aws-sdk/client-s3';
import { Readable } from 'stream';
import { getConfig } from '../config/env';
import { logger } from '../logging/logger';

let s3ClientInstance: S3Client | null = null;
const memoryStore = new Map<string, Buffer>();

export function getS3Client(): S3Client {
  if (!s3ClientInstance) {
    const config = getConfig();
    s3ClientInstance = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY_ID,
        secretAccessKey: config.S3_SECRET_ACCESS_KEY,
      },
      forcePathStyle: config.S3_FORCE_PATH_STYLE,
    });
  }
  return s3ClientInstance;
}

export interface UploadFileOptions {
  key: string;
  body: Buffer;
  contentType?: string;
  bucket?: string;
}

export async function uploadFile(options: UploadFileOptions): Promise<string> {
  const config = getConfig();
  const bucket = options.bucket || config.S3_BUCKET;

  try {
    const client = getS3Client();
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: options.key,
        Body: options.body,
        ContentType: options.contentType || 'application/octet-stream',
      }),
    );
    return options.key;
  } catch (err) {
    logger.warn(
      { err: (err as Error).message, key: options.key },
      'S3 upload failed, using memory store fallback',
    );
    memoryStore.set(`${bucket}:${options.key}`, options.body);
    return options.key;
  }
}

export async function downloadFile(key: string, bucketOverride?: string): Promise<Buffer> {
  const config = getConfig();
  const bucket = bucketOverride || config.S3_BUCKET;

  // Check memory store fallback first
  const mem = memoryStore.get(`${bucket}:${key}`);
  if (mem) {
    return mem;
  }

  const client = getS3Client();
  const res = await client.send(
    new GetObjectCommand({
      Bucket: bucket,
      Key: key,
    }),
  );

  if (!res.Body) {
    throw new Error(`S3 download returned empty body for key: ${key}`);
  }

  const stream = res.Body as Readable;
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks);
}

export async function deleteFile(key: string, bucketOverride?: string): Promise<void> {
  const config = getConfig();
  const bucket = bucketOverride || config.S3_BUCKET;

  memoryStore.delete(`${bucket}:${key}`);

  try {
    const client = getS3Client();
    await client.send(
      new DeleteObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
  } catch (err) {
    logger.warn({ err: (err as Error).message, key }, 'Failed to delete S3 object');
  }
}

export async function ensureBucket(bucketOverride?: string): Promise<void> {
  const config = getConfig();
  const bucket = bucketOverride || config.S3_BUCKET;

  try {
    const client = getS3Client();
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      logger.info({ bucket }, 'S3 bucket created successfully');
    }
  } catch (err) {
    logger.warn({ err: (err as Error).message, bucket }, 'Could not initialize S3 bucket');
  }
}
