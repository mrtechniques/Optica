import { Injectable } from '@nestjs/common';
import type { IStorageProvider } from './interfaces/storage-provider.interface';
import { LocalStorageProvider } from './providers/local-storage.provider';
import { S3StorageProvider } from './providers/s3-storage.provider';
import { StorageConfigService } from './storage-config.service';
import { StorageKeyService } from './storage-key.service';

@Injectable()
export class StorageProviderFactory {
  constructor(
    private readonly configService: StorageConfigService,
    private readonly keyService: StorageKeyService,
  ) {}

  createProvider(): IStorageProvider {
    const providerType = this.configService.getProviderType();
    if (providerType === 's3') {
      return new S3StorageProvider(
        this.configService.getS3Config(),
        this.keyService,
      );
    }
    return new LocalStorageProvider(
      this.configService.getLocalStorageRoot(),
      this.keyService,
    );
  }
}
