import {
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Global, Injectable, Module } from '@nestjs/common';
import { env } from '../config/env';

/** Private S3-compatible bucket (SeaweedFS locally, Cellar on Clever Cloud, a Railway bucket on QA staging). Access only via presigned URLs (SE-04). */
@Injectable()
export class StorageService {
  private client?: S3Client;

  private s3(): S3Client {
    if (!this.client) {
      const e = env();
      this.client = new S3Client({
        endpoint: e.S3_ENDPOINT,
        region: e.S3_REGION,
        // Path style for SeaweedFS and Cellar; Railway buckets need virtual-host style (S3_FORCE_PATH_STYLE=false).
        forcePathStyle: e.S3_FORCE_PATH_STYLE,
        // The SDK otherwise signs a CRC32 of an empty body into presigned PUT URLs; S3-compatible stores
        // (SeaweedFS locally, Ceph-based Cellar) then reject the browser upload with BadDigest.
        requestChecksumCalculation: 'WHEN_REQUIRED',
        responseChecksumValidation: 'WHEN_REQUIRED',
        credentials: { accessKeyId: e.S3_ACCESS_KEY, secretAccessKey: e.S3_SECRET_KEY },
      });
    }
    return this.client;
  }

  /** Presigned PUT, valid 10 minutes. The content type and length are part of the signature. */
  async presignPut(key: string, mimeType: string, sizeBytes: number): Promise<string> {
    return getSignedUrl(
      this.s3(),
      new PutObjectCommand({
        Bucket: env().S3_BUCKET,
        Key: key,
        ContentType: mimeType,
        ContentLength: sizeBytes,
      }),
      { expiresIn: 600 },
    );
  }

  /** Presigned GET, valid 5 minutes. */
  async presignGet(key: string, downloadName?: string): Promise<string> {
    return getSignedUrl(
      this.s3(),
      new GetObjectCommand({
        Bucket: env().S3_BUCKET,
        Key: key,
        ResponseContentDisposition: downloadName
          ? `inline; filename="${downloadName.replace(/[^\w.\- ]/g, '_')}"`
          : undefined,
      }),
      { expiresIn: 300 },
    );
  }

  async head(key: string): Promise<{ size: number; contentType?: string } | null> {
    try {
      const r = await this.s3().send(new HeadObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
      return { size: r.ContentLength ?? 0, contentType: r.ContentType };
    } catch {
      return null;
    }
  }

  async getBuffer(key: string): Promise<Buffer> {
    const r = await this.s3().send(new GetObjectCommand({ Bucket: env().S3_BUCKET, Key: key }));
    const bytes = await r.Body!.transformToByteArray();
    return Buffer.from(bytes);
  }

  async put(key: string, body: Buffer, mimeType: string): Promise<void> {
    await this.s3().send(
      new PutObjectCommand({
        Bucket: env().S3_BUCKET,
        Key: key,
        Body: body,
        ContentType: mimeType,
      }),
    );
  }

  async ping(): Promise<boolean> {
    try {
      await this.s3().send(new HeadBucketCommand({ Bucket: env().S3_BUCKET }));
      return true;
    } catch {
      return false;
    }
  }
}

/** SE-04: check the real type from magic bytes, never the file extension. */
export function sniffMime(buf: Buffer): 'image/jpeg' | 'image/png' | 'application/pdf' | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-')
    return 'application/pdf';
  return null;
}

@Global()
@Module({ providers: [StorageService], exports: [StorageService] })
export class StorageModule {}
