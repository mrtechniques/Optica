import type { Readable } from 'node:stream';

export type StorageProviderType = 'local' | 's3';

export interface PutObjectInput {
  key: string;
  body: Readable | Buffer;
  contentType: string;
  contentLength?: number;
  expectedSha256?: string;
  metadata?: Record<string, string>;
  overwrite?: boolean;
}

export interface PutObjectResult {
  provider: StorageProviderType;
  key: string;
  sizeBytes: number;
  checksumSha256: string;
  integrityStatus: 'VERIFIED' | 'UNVERIFIED';
  etag?: string;
}

export interface GetObjectResult {
  stream: Readable;
  contentType?: string;
  sizeBytes?: number;
  etag?: string;
}

export interface HeadObjectResult {
  exists: boolean;
  sizeBytes?: number;
  contentType?: string;
  checksumSha256?: string;
  etag?: string;
  lastModified?: Date;
}

export interface CopyObjectInput {
  sourceKey: string;
  destinationKey: string;
  organizationId: string;
}

export interface VerifyChecksumResult {
  key: string;
  expectedSha256?: string;
  actualSha256?: string;
  status: 'VERIFIED' | 'MISMATCH' | 'UNVERIFIED';
}

export interface StorageHealthResult {
  provider: StorageProviderType;
  healthy: boolean;
  checkedAt: string;
  message: string;
}

export interface ListedStorageObject {
  key: string;
  sizeBytes?: number;
  lastModified?: Date;
}

export interface ListObjectsPageOptions {
  cursor?: string;
  limit?: number;
}

export interface ListObjectsPageResult {
  items: ListedStorageObject[];
  nextCursor?: string;
  isTruncated: boolean;
}

export interface MalwareScanOutcome {
  scanStatus:
    'PENDING' | 'CLEAN' | 'INFECTED' | 'FAILED' | 'SCAN_NOT_CONFIGURED';
  message: string;
  scannedAt?: Date;
}

export interface IMalwareScannerAdapter {
  readonly scannerName: string;
  isConfigured(): boolean;
  scanStream(stream: Readable, mimeType: string): Promise<MalwareScanOutcome>;
}
