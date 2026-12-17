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

  isEnvUnscannedRetrievalAllowed(): boolean {
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      return false;
    }
    const raw = this.configService.get<boolean | string>(
      'DOCUMENT_ALLOW_UNSCANNED_RETRIEVAL',
    );
    return raw === true || raw === 'true';
  }

  getClamavConfig(): {
    host: string;
    port: number;
    connectTimeoutMs: number;
    scanTimeoutMs: number;
    maxStreamBytes: number;
  } {
    const host =
      this.configService.get<string>('DOCUMENT_CLAMAV_HOST')?.trim() ||
      '127.0.0.1';
    const portRaw = this.configService.get<number | string>(
      'DOCUMENT_CLAMAV_PORT',
    );
    const port = portRaw !== undefined ? Number(portRaw) : 3310;
    const connectRaw = this.configService.get<number | string>(
      'DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS',
    );
    const connectTimeoutMs =
      connectRaw !== undefined ? Number(connectRaw) : 5_000;
    const scanRaw = this.configService.get<number | string>(
      'DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS',
    );
    const scanTimeoutMs = scanRaw !== undefined ? Number(scanRaw) : 60_000;
    const maxBytesRaw = this.configService.get<number | string>(
      'DOCUMENT_CLAMAV_MAX_STREAM_BYTES',
    );
    const maxStreamBytes =
      maxBytesRaw !== undefined ? Number(maxBytesRaw) : 104_857_600;

    return {
      host,
      port: Number.isInteger(port) && port >= 1 && port <= 65535 ? port : 3310,
      connectTimeoutMs:
        Number.isInteger(connectTimeoutMs) && connectTimeoutMs >= 500
          ? connectTimeoutMs
          : 5_000,
      scanTimeoutMs:
        Number.isInteger(scanTimeoutMs) && scanTimeoutMs >= 1000
          ? scanTimeoutMs
          : 60_000,
      maxStreamBytes:
        Number.isInteger(maxStreamBytes) && maxStreamBytes >= 1024
          ? maxStreamBytes
          : 104_857_600,
    };
  }

  isPurgeExecutionEnabled(): boolean {
    const raw = this.configService.get<boolean | string>(
      'DOCUMENT_PURGE_EXECUTION_ENABLED',
    );
    return raw === true || raw === 'true';
  }

  isPurgeSchedulerEnabled(): boolean {
    const raw = this.configService.get<boolean | string>(
      'DOCUMENT_PURGE_SCHEDULER_ENABLED',
    );
    return raw === true || raw === 'true';
  }

  getPurgeGracePeriodMs(): number {
    const raw = this.configService.get<number | string>(
      'DOCUMENT_PURGE_GRACE_PERIOD_MS',
    );
    if (raw === undefined || raw === null || raw === '') {
      return 86_400_000; // 24h default operational grace period
    }
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : 86_400_000;
  }

  getPurgeClaimLeaseMs(): number {
    const raw = this.configService.get<number | string>(
      'DOCUMENT_PURGE_CLAIM_LEASE_MS',
    );
    if (raw === undefined || raw === null || raw === '') {
      return 120_000;
    }
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 5_000 ? parsed : 120_000;
  }

  getPurgeIntervalMinutes(): number {
    const raw = this.configService.get<number | string>(
      'DOCUMENT_PURGE_INTERVAL_MINUTES',
    );
    if (raw === undefined || raw === null || raw === '') {
      return 15;
    }
    const parsed = Number(raw);
    return Number.isInteger(parsed) && parsed >= 1 ? parsed : 15;
  }
}
