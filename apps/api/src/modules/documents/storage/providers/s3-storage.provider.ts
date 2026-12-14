import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PassThrough, Readable } from 'node:stream';
import type { IStorageProvider } from '../interfaces/storage-provider.interface';
import type {
  CopyObjectInput,
  GetObjectResult,
  HeadObjectResult,
  ListedStorageObject,
  ListObjectsPageOptions,
  ListObjectsPageResult,
  PutObjectInput,
  PutObjectResult,
  StorageHealthResult,
  VerifyChecksumResult,
} from '../interfaces/storage.types';
import {
  StorageAccessDeniedError,
  StorageChecksumMismatchError,
  StorageConfigurationError,
  StorageError,
  StorageObjectAlreadyExistsError,
  StorageObjectNotFoundError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from '../storage-errors';
import { StorageKeyService } from '../storage-key.service';

export interface S3StorageConfig {
  endpoint?: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  serverSideEncryption?: string;
  requestTimeoutMs?: number;
}

export class S3StorageProvider implements IStorageProvider {
  readonly providerName = 's3' as const;
  private readonly logger = new Logger(S3StorageProvider.name);
  private readonly client: S3Client;

  constructor(
    private readonly config: S3StorageConfig,
    private readonly keyService: StorageKeyService,
    injectedClient?: S3Client,
  ) {
    if (
      !config.region?.trim() ||
      !config.bucket?.trim() ||
      !config.accessKeyId?.trim() ||
      !config.secretAccessKey?.trim()
    ) {
      throw new StorageConfigurationError(
        'S3 storage requires region, bucket, accessKeyId, and secretAccessKey',
      );
    }

    this.client =
      injectedClient ??
      new S3Client({
        region: config.region.trim(),
        endpoint: config.endpoint?.trim() || undefined,
        forcePathStyle: config.forcePathStyle,
        credentials: {
          accessKeyId: config.accessKeyId.trim(),
          secretAccessKey: config.secretAccessKey.trim(),
        },
        requestHandler: config.requestTimeoutMs
          ? { requestTimeout: config.requestTimeoutMs }
          : undefined,
      });
  }

  private mapS3Error(err: unknown, key: string): StorageError {
    if (err instanceof StorageError) return err;
    const errorObj = err as {
      name?: string;
      Code?: string;
      $metadata?: { httpStatusCode?: number };
    };
    const code = errorObj?.Code ?? errorObj?.name ?? '';
    const status = errorObj?.$metadata?.httpStatusCode;

    if (
      code === 'PreconditionFailed' ||
      code === 'ConditionalRequestConflict' ||
      status === 412
    ) {
      return new StorageObjectAlreadyExistsError(key, err);
    }
    if (code === 'NoSuchKey' || code === 'NotFound' || status === 404) {
      return new StorageObjectNotFoundError(key, err);
    }
    if (code === 'AccessDenied' || status === 403) {
      return new StorageAccessDeniedError(
        'Access denied by S3-compatible storage provider',
        err,
      );
    }
    if (
      code === 'TimeoutError' ||
      code === 'RequestTimeout' ||
      code === 'ETIMEDOUT'
    ) {
      return new StorageTimeoutError(
        'S3-compatible storage request timed out',
        err,
      );
    }
    if (
      code === 'NoSuchBucket' ||
      code === 'ECONNREFUSED' ||
      code === 'ENOTFOUND' ||
      status === 503
    ) {
      return new StorageProviderUnavailableError(
        'S3-compatible storage bucket or endpoint is unavailable',
        err,
      );
    }
    return new StorageError(
      'STORAGE_IO_ERROR',
      'S3-compatible storage operation failed',
      { retryable: true, cause: err },
    );
  }

  async putObject(input: PutObjectInput): Promise<PutObjectResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(input.key);

    const hash = createHash('sha256');
    let sizeBytes = 0;
    let bodyToSend: Buffer | PassThrough;

    if (Buffer.isBuffer(input.body)) {
      hash.update(input.body);
      sizeBytes = input.body.length;
      bodyToSend = input.body;
    } else {
      const passThrough = new PassThrough();
      input.body.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        sizeBytes += buf.length;
        hash.update(buf);
      });
      input.body.pipe(passThrough);
      bodyToSend = passThrough;
    }

    try {
      const result = await this.client.send(
        new PutObjectCommand({
          Bucket: this.config.bucket,
          Key: normalizedKey,
          Body: bodyToSend,
          ContentType: input.contentType,
          ContentLength:
            input.contentLength ??
            (Buffer.isBuffer(bodyToSend) ? bodyToSend.length : undefined),
          Metadata: input.metadata,
          ServerSideEncryption: this.config.serverSideEncryption
            ? (this.config.serverSideEncryption as 'AES256' | 'aws:kms')
            : undefined,
          IfNoneMatch: input.overwrite ? undefined : '*',
        }),
      );

      const checksumSha256 = hash.digest('hex');
      if (
        input.expectedSha256 &&
        input.expectedSha256.toLowerCase() !== checksumSha256.toLowerCase()
      ) {
        let cleanupDeleteFailed = false;
        try {
          await this.deleteObject(normalizedKey);
        } catch (cleanupErr) {
          cleanupDeleteFailed = true;
          const keyHash = createHash('sha256')
            .update(normalizedKey)
            .digest('hex')
            .slice(0, 16);
          const errName =
            cleanupErr instanceof Error ? cleanupErr.name : 'UnknownError';
          this.logger.warn(
            `S3 post-mismatch cleanup deletion failed (keyHash=${keyHash}, error=${errName}); object remains pending lifecycle cleanup`,
          );
        }
        throw new StorageChecksumMismatchError(normalizedKey, undefined, {
          cleanupDeleteFailed,
        });
      }

      return {
        provider: this.providerName,
        key: normalizedKey,
        sizeBytes,
        checksumSha256,
        integrityStatus: input.expectedSha256 ? 'VERIFIED' : 'UNVERIFIED',
        etag: result.ETag,
      };
    } catch (err) {
      throw this.mapS3Error(err, normalizedKey);
    }
  }

  async getObject(key: string): Promise<GetObjectResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    try {
      const res = await this.client.send(
        new GetObjectCommand({
          Bucket: this.config.bucket,
          Key: normalizedKey,
        }),
      );
      if (!res.Body) {
        throw new StorageObjectNotFoundError(normalizedKey);
      }
      return {
        stream: res.Body as Readable,
        contentType: res.ContentType,
        sizeBytes: res.ContentLength,
        etag: res.ETag,
      };
    } catch (err) {
      throw this.mapS3Error(err, normalizedKey);
    }
  }

  async headObject(key: string): Promise<HeadObjectResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    try {
      const res = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.config.bucket,
          Key: normalizedKey,
        }),
      );
      return {
        exists: true,
        sizeBytes: res.ContentLength,
        contentType: res.ContentType,
        etag: res.ETag,
        lastModified: res.LastModified,
      };
    } catch (err) {
      const mapped = this.mapS3Error(err, normalizedKey);
      if (mapped instanceof StorageObjectNotFoundError) {
        return { exists: false };
      }
      throw mapped;
    }
  }

  async deleteObject(key: string): Promise<void> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.config.bucket,
          Key: normalizedKey,
        }),
      );
    } catch (err) {
      const mapped = this.mapS3Error(err, normalizedKey);
      if (mapped instanceof StorageObjectNotFoundError) {
        return;
      }
      throw mapped;
    }
  }

  async copyObject(input: CopyObjectInput): Promise<void> {
    const srcKey = this.keyService.assertKeyBelongsToOrganization(
      input.organizationId,
      input.sourceKey,
    );
    const dstKey = this.keyService.assertKeyBelongsToOrganization(
      input.organizationId,
      input.destinationKey,
    );

    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.config.bucket,
          CopySource: `${this.config.bucket}/${srcKey}`,
          Key: dstKey,
          ServerSideEncryption: this.config.serverSideEncryption
            ? (this.config.serverSideEncryption as 'AES256' | 'aws:kms')
            : undefined,
        }),
      );
    } catch (err) {
      throw this.mapS3Error(err, srcKey);
    }
  }

  async objectExists(key: string): Promise<boolean> {
    const head = await this.headObject(key);
    return head.exists;
  }

  async verifyChecksum(
    key: string,
    expectedSha256?: string,
  ): Promise<VerifyChecksumResult> {
    const normalizedKey = this.keyService.normalizeAndValidateKey(key);
    const { stream } = await this.getObject(normalizedKey);
    const hash = createHash('sha256');
    for await (const chunk of stream) {
      hash.update(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const actualSha256 = hash.digest('hex');

    if (!expectedSha256) {
      return {
        key: normalizedKey,
        actualSha256,
        status: 'UNVERIFIED',
      };
    }

    const matches =
      actualSha256.toLowerCase() === expectedSha256.trim().toLowerCase();
    return {
      key: normalizedKey,
      expectedSha256: expectedSha256.trim().toLowerCase(),
      actualSha256,
      status: matches ? 'VERIFIED' : 'MISMATCH',
    };
  }

  async listObjects(prefix: string): Promise<ListedStorageObject[]> {
    const cleanPrefix = prefix.trim().replace(/^\/+/, '');
    const results: ListedStorageObject[] = [];
    let continuationToken: string | undefined;

    try {
      do {
        const res = await this.client.send(
          new ListObjectsV2Command({
            Bucket: this.config.bucket,
            Prefix: cleanPrefix,
            ContinuationToken: continuationToken,
          }),
        );
        for (const item of res.Contents ?? []) {
          if (item.Key) {
            results.push({
              key: item.Key,
              sizeBytes: item.Size,
              lastModified: item.LastModified,
            });
          }
        }
        continuationToken = res.IsTruncated
          ? res.NextContinuationToken
          : undefined;
      } while (continuationToken);

      return results;
    } catch (err) {
      throw this.mapS3Error(err, cleanPrefix);
    }
  }

  async listObjectsPage(
    prefix: string,
    options?: ListObjectsPageOptions,
  ): Promise<ListObjectsPageResult> {
    const cleanPrefix = prefix.trim().replace(/^\/+/, '');
    const limit = Math.min(1000, Math.max(1, options?.limit ?? 200));
    try {
      const res = await this.client.send(
        new ListObjectsV2Command({
          Bucket: this.config.bucket,
          Prefix: cleanPrefix,
          MaxKeys: limit,
          ContinuationToken: options?.cursor,
        }),
      );
      const items: ListedStorageObject[] = [];
      for (const item of res.Contents ?? []) {
        if (item.Key) {
          items.push({
            key: item.Key,
            sizeBytes: item.Size,
            lastModified: item.LastModified,
          });
        }
      }
      return {
        items,
        nextCursor: res.IsTruncated ? res.NextContinuationToken : undefined,
        isTruncated: Boolean(res.IsTruncated),
      };
    } catch (err) {
      throw this.mapS3Error(err, cleanPrefix);
    }
  }

  async healthCheck(): Promise<StorageHealthResult> {
    try {
      await this.client.send(
        new HeadBucketCommand({ Bucket: this.config.bucket }),
      );
      return {
        provider: this.providerName,
        healthy: true,
        checkedAt: new Date().toISOString(),
        message: 'S3-compatible storage bucket is reachable',
      };
    } catch {
      return {
        provider: this.providerName,
        healthy: false,
        checkedAt: new Date().toISOString(),
        message: 'S3-compatible storage bucket check failed',
      };
    }
  }
}
