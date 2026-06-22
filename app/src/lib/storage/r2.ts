// =====================================================================
// r2.ts — Cloudflare R2 client (S3-compatible) for resume storage.
//
// Provides presigned upload/download URLs and object management.
// Uses the AWS SDK v3 configured against R2's S3 endpoint.
// =====================================================================

import 'server-only';
import { S3Client, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { serverEnv } from '@/app/src/lib/env';

let _client: S3Client | null = null;

function r2Client(): S3Client {
  if (_client) return _client;
  const env = serverEnv();
  _client = new S3Client({
    region: 'auto',
    endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    },
  });
  return _client;
}

/**
 * Generate a presigned PUT URL for direct browser upload.
 * The client uploads the file directly to R2 without passing through our server.
 */
export async function getPresignedUploadUrl(
  key: string,
  contentType: string,
  expiresIn = 600, // 10 minutes
): Promise<string> {
  const env = serverEnv();
  const command = new PutObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(r2Client(), command, { expiresIn });
}

/**
 * Generate a presigned GET URL for downloading a stored file.
 */
export async function getPresignedDownloadUrl(
  key: string,
  expiresIn = 3600, // 1 hour
): Promise<string> {
  const env = serverEnv();
  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: key,
  });
  return getSignedUrl(r2Client(), command, { expiresIn });
}

/**
 * Download a file from R2 and return it as a Buffer.
 * Used server-side during PDF parsing.
 */
export async function downloadFile(key: string): Promise<Buffer> {
  const env = serverEnv();
  const command = new GetObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: key,
  });
  const response = await r2Client().send(command);
  if (!response.Body) throw new Error(`R2: empty body for key ${key}`);
  // response.Body is a ReadableStream in Node — collect to Buffer
  const chunks: Uint8Array[] = [];
  for await (const chunk of response.Body as AsyncIterable<Uint8Array>) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Delete a file from R2.
 */
export async function deleteFile(key: string): Promise<void> {
  const env = serverEnv();
  const command = new DeleteObjectCommand({
    Bucket: env.R2_BUCKET_NAME,
    Key: key,
  });
  await r2Client().send(command);
}
