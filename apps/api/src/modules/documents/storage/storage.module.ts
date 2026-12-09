import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DOCUMENT_STORAGE_PROVIDER } from './interfaces/storage-provider.interface';
import { StorageConfigService } from './storage-config.service';
import { StorageKeyService } from './storage-key.service';
import { StorageProviderFactory } from './storage-provider.factory';
import { DocumentStorageService } from './storage.service';

@Module({
  imports: [ConfigModule],
  providers: [
    StorageConfigService,
    StorageKeyService,
    StorageProviderFactory,
    {
      provide: DOCUMENT_STORAGE_PROVIDER,
      useFactory: (factory: StorageProviderFactory) => factory.createProvider(),
      inject: [StorageProviderFactory],
    },
    DocumentStorageService,
  ],
  exports: [
    DOCUMENT_STORAGE_PROVIDER,
    StorageConfigService,
    StorageKeyService,
    DocumentStorageService,
  ],
})
export class DocumentStorageModule {}
