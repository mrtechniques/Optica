import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { validateEnv } from '../../../config/env.validation';
import { LocalStorageProvider } from './providers/local-storage.provider';
import { S3StorageProvider } from './providers/s3-storage.provider';
import { StorageConfigService } from './storage-config.service';
import { StorageConfigurationError } from './storage-errors';
import { StorageKeyService } from './storage-key.service';
import { DocumentStorageModule } from './storage.module';
import { DocumentStorageService } from './storage.service';

describe('Document Storage Architecture & DI (Module 19 Phase 3)', () => {
  it('resolves DocumentStorageService with LocalStorageProvider without requiring S3 credentials', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [DocumentStorageModule],
    })
      .overrideProvider(ConfigService)
      .useValue(
        new ConfigService({
          DOCUMENT_STORAGE_PROVIDER: 'local',
        }),
      )
      .compile();

    const storageService = moduleRef.get(DocumentStorageService);
    expect(storageService.getProviderName()).toBe('local');
  });

  it('selects S3StorageProvider when configured and rejects missing S3 credentials', () => {
    const keyService = new StorageKeyService();
    const missingS3Config = new StorageConfigService(
      new ConfigService({
        DOCUMENT_STORAGE_PROVIDER: 's3',
      }),
    );

    expect(() => missingS3Config.getS3Config()).toThrow(
      StorageConfigurationError,
    );

    const validS3Config = new StorageConfigService(
      new ConfigService({
        DOCUMENT_STORAGE_PROVIDER: 's3',
        DOCUMENT_S3_REGION: 'ap-south-1',
        DOCUMENT_S3_BUCKET: 'optica-bucket',
        DOCUMENT_S3_ACCESS_KEY_ID: 'key',
        DOCUMENT_S3_SECRET_ACCESS_KEY: 'secret',
      }),
    );

    const provider = new S3StorageProvider(
      validS3Config.getS3Config(),
      keyService,
    );
    expect(provider.providerName).toBe('s3');

    const localProvider = new LocalStorageProvider(
      'apps/api/storage',
      keyService,
    );
    expect(localProvider.providerName).toBe('local');
  });

  it('validates env configuration for local vs s3 storage modes', () => {
    const localEnv = validateEnv({ DOCUMENT_STORAGE_PROVIDER: 'local' });
    expect(localEnv.DOCUMENT_STORAGE_PROVIDER).toBe('local');

    expect(() => validateEnv({ DOCUMENT_STORAGE_PROVIDER: 's3' })).toThrow(
      /DOCUMENT_S3_REGION/,
    );
  });

  it('generates opaque tenant-scoped keys without PII', () => {
    const keyService = new StorageKeyService();
    const orgId = randomUUID();
    const key = keyService.generateObjectKey({
      organizationId: orgId,
      versionNumber: 3,
      extension: 'pdf',
    });

    expect(key.startsWith(`${orgId}/`)).toBe(true);
    expect(key).toMatch(/\/v3-[0-9a-f-]+\.pdf$/);
  });
});
