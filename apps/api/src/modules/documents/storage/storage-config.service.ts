import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as path from 'node:path';
import type { StorageProviderType } from './interfaces/storage.types';
import type { S3StorageConfig } from './providers/s3-storage.provider';
import { StorageConfigurationError } from './storage-errors';

const DEFAULT_S3_REQUEST_TIMEOUT_MS = 30_000;
const MIN_S3_REQUEST_TIMEOUT_MS = 1_000;
const MAX_S3_REQUEST_TIMEOUT_MS = 300_000;

@Injectable()
export class StorageConfigService {
  constructor(private readonly configService: ConfigService) {}

  getProviderType(): StorageProviderType {
    const raw =
      this.configService.get<string>('DOCUMENT_STORAGE_PROVIDER') ?? 'local';
    if (raw === 'local' || raw === 's3') {
      return raw;
    }
    throw new StorageConfigurationError(
      `Unsupported DOCUMENT_STORAGE_PROVIDER: ${raw}`,
    );
  }

  getLocalStorageRoot(): string {
    const configured = this.configService.get<string>(
      'DOCUMENT_LOCAL_STORAGE_ROOT',
    );
    if (configured && configured.trim().length > 0) {
      return path.resolve(configured.trim());
    }
    const cwd = process.cwd();
    const endsWithApi =
      cwd.endsWith(`${path.sep}apps${path.sep}api`) ||
      cwd.endsWith('/apps/api');
    return endsWithApi
      ? path.resolve(cwd, 'storage')
      : path.resolve(cwd, 'apps', 'api', 'storage');
  }

  getS3RequestTimeoutMs(): number {
    const raw = this.configService.get<number | string>(
      'DOCUMENT_S3_REQUEST_TIMEOUT_MS',
    );
    if (raw === undefined || raw === null || raw === '') {
      return DEFAULT_S3_REQUEST_TIMEOUT_MS;
    }
    const parsed = typeof raw === 'number' ? raw : Number(String(raw).trim());
    if (
      !Number.isFinite(parsed) ||
      !Number.isInteger(parsed) ||
      parsed < MIN_S3_REQUEST_TIMEOUT_MS ||
      parsed > MAX_S3_REQUEST_TIMEOUT_MS
    ) {
      throw new StorageConfigurationError(
        `Invalid DOCUMENT_S3_REQUEST_TIMEOUT_MS: must be an integer between ${MIN_S3_REQUEST_TIMEOUT_MS} and ${MAX_S3_REQUEST_TIMEOUT_MS} ms`,
      );
    }
    return parsed;
  }

  getS3Config(): S3StorageConfig {
    const region = this.configService.get<string>('DOCUMENT_S3_REGION') ?? '';
    const bucket = this.configService.get<string>('DOCUMENT_S3_BUCKET') ?? '';
    const accessKeyId =
      this.configService.get<string>('DOCUMENT_S3_ACCESS_KEY_ID') ?? '';
    const secretAccessKey =
      this.configService.get<string>('DOCUMENT_S3_SECRET_ACCESS_KEY') ?? '';

    if (
      !region.trim() ||
      !bucket.trim() ||
      !accessKeyId.trim() ||
      !secretAccessKey.trim()
    ) {
      throw new StorageConfigurationError(
        'Missing required S3 storage configuration (region, bucket, accessKeyId, secretAccessKey)',
      );
    }

    const forcePathStyleRaw = this.configService.get<boolean | string>(
      'DOCUMENT_S3_FORCE_PATH_STYLE',
    );

    return {
      endpoint: this.configService.get<string>('DOCUMENT_S3_ENDPOINT'),
      region: region.trim(),
      bucket: bucket.trim(),
      accessKeyId: accessKeyId.trim(),
      secretAccessKey: secretAccessKey.trim(),
      forcePathStyle:
        forcePathStyleRaw === true || forcePathStyleRaw === 'true',
      serverSideEncryption: this.configService.get<string>(
        'DOCUMENT_S3_SERVER_SIDE_ENCRYPTION',
      ),
      requestTimeoutMs: this.getS3RequestTimeoutMs(),
    };
  }

  getScannerProvider(): 'disabled' | 'clamav' {
    const raw =
      this.configService.get<string>('DOCUMENT_SCANNER_PROVIDER') ?? 'disabled';
    return raw === 'clamav' ? 'clamav' : 'disabled';
  }
}
