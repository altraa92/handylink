import { randomUUID } from 'node:crypto';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../config/env.js';
import { AppError } from './errors.js';

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

export type UploadMimeType =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'application/pdf';
export type UploadExtension = 'jpg' | 'png' | 'webp' | 'pdf';

export interface DetectedUpload {
  mimeType: UploadMimeType;
  extension: UploadExtension;
}

/** Path-style client: MinIO and VersityGW do not support virtual-hosted bucket URLs. */
export const s3Client = new S3Client({
  endpoint: env.S3_ENDPOINT,
  region: env.S3_REGION,
  credentials: {
    accessKeyId: env.S3_ACCESS_KEY,
    secretAccessKey: env.S3_SECRET_KEY,
  },
  forcePathStyle: true,
});

function rejectFileType(message: string): never {
  throw new AppError(400, 'INVALID_FILE_TYPE', message);
}

/**
 * Detects the real file type from magic bytes only. Client-supplied Content-Type
 * values are deliberately ignored — a disguised SVG/executable must never be
 * stored as an image.
 */
export function detectAndValidateUpload(
  buffer: Buffer,
  opts?: { allowPdf?: boolean },
): DetectedUpload {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    rejectFileType('Uploaded file is empty');
  }

  const head = buffer.subarray(0, 16).toString('latin1');

  // Explicitly block active/markup content and executables before type sniffing.
  if (
    /^\s*(?:<svg\b|<\?xml\b|<!doctype\b|<html\b|<script\b|<iframe\b)/i.test(head) ||
    /^\s*#!/.test(head)
  ) {
    rejectFileType('SVG, XML, HTML and script uploads are not allowed');
  }
  if (
    buffer.length >= 2 &&
    ((buffer[0] === 0x4d && buffer[1] === 0x5a) || (buffer[0] === 0x5a && buffer[1] === 0x4d))
  ) {
    rejectFileType('Executable uploads are not allowed');
  }
  if (
    buffer.length >= 4 &&
    buffer[0] === 0x7f &&
    buffer[1] === 0x45 &&
    buffer[2] === 0x4c &&
    buffer[3] === 0x46
  ) {
    rejectFileType('Executable uploads are not allowed');
  }
  if (buffer.length >= 2 && buffer[0] === 0x23 && buffer[1] === 0x21) {
    rejectFileType('Script uploads are not allowed');
  }

  const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  const isPng =
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a;
  const isWebp =
    buffer.length >= 12 && head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP';
  const isPdf = opts?.allowPdf === true && buffer.length >= 5 && head.startsWith('%PDF-');

  if (!isJpeg && !isPng && !isWebp && !isPdf) {
    rejectFileType('Unsupported or unknown file type');
  }

  const maxBytes = isPdf ? MAX_PDF_BYTES : MAX_IMAGE_BYTES;
  if (buffer.length > maxBytes) {
    throw new AppError(
      400,
      'FILE_TOO_LARGE',
      `File exceeds the ${maxBytes} byte limit for this file type`,
    );
  }

  if (isPng) return { mimeType: 'image/png', extension: 'png' };
  if (isJpeg) return { mimeType: 'image/jpeg', extension: 'jpg' };
  if (isWebp) return { mimeType: 'image/webp', extension: 'webp' };
  return { mimeType: 'application/pdf', extension: 'pdf' };
}

function normalizeFolder(folder: string): string {
  return folder.replace(/^\/+|\/+$/g, '');
}

/** Stores a validated image in the public bucket and returns its path-style URL. */
export async function uploadPublicFile(
  buffer: Buffer,
  folder: string,
): Promise<{ key: string; mimeType: string; publicUrl: string }> {
  const detected = detectAndValidateUpload(buffer, { allowPdf: false });
  const key = `${normalizeFolder(folder)}/${randomUUID()}.${detected.extension}`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET_PUBLIC,
      Key: key,
      Body: buffer,
      ContentType: detected.mimeType,
      ContentLength: buffer.length,
    }),
  );

  return {
    key,
    mimeType: detected.mimeType,
    publicUrl: `${env.S3_PUBLIC_URL.replace(/\/+$/, '')}/${env.S3_BUCKET_PUBLIC}/${key}`,
  };
}

/** Stores a validated image (or PDF when allowed) in the private KYC bucket. */
export async function uploadPrivateFile(
  buffer: Buffer,
  folder: string,
  opts?: { allowPdf?: boolean },
): Promise<{ key: string; mimeType: string }> {
  const detected = detectAndValidateUpload(buffer, { allowPdf: opts?.allowPdf ?? true });
  const key = `${normalizeFolder(folder)}/${randomUUID()}.${detected.extension}`;

  await s3Client.send(
    new PutObjectCommand({
      Bucket: env.S3_BUCKET_PRIVATE,
      Key: key,
      Body: buffer,
      ContentType: detected.mimeType,
      ContentLength: buffer.length,
    }),
  );

  return { key, mimeType: detected.mimeType };
}

/** Short-lived presigned GET URL for a private object (60s by default). */
export async function getPresignedPrivateUrl(
  key: string,
  expiresInSeconds = 60,
): Promise<string> {
  return getSignedUrl(
    s3Client,
    new GetObjectCommand({ Bucket: env.S3_BUCKET_PRIVATE, Key: key }),
    { expiresIn: expiresInSeconds },
  );
}

/** Removes a private object (used by the KYC purge sweeper and redactions). */
export async function deletePrivateObject(key: string): Promise<void> {
  await s3Client.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET_PRIVATE, Key: key }));
}
