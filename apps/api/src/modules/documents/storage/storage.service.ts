import { Inject, Injectable } from '@nestjs/common';
import {
  DOCUMENT_STORAGE_PROVIDER,
  type IStorageProvider,
} from './interfaces/storage-provider.interface';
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
  StorageProviderType,
  VerifyChecksumResult,
} from './interfaces/storage.types';
import { StorageKeyService } from './storage-key.service';

@Injectable()
export class DocumentStorageService {
  constructor(
    @Inject(DOCUMENT_STORAGE_PROVIDER)
    private readonly provider: IStorageProvider,
    private readonly keyService: StorageKeyService,
  ) {}

  getProviderName(): StorageProviderType {
    return this.provider.providerName;
  }

  generateKey(params: {
    organizationId: string;
    versionNumber?: number;
    extension?: string;
  }): string {
    return this.keyService.generateObjectKey(params);
  }

  putObject(input: PutObjectInput): Promise<PutObjectResult> {
    return this.provider.putObject(input);
  }

  getObject(key: string): Promise<GetObjectResult> {
    return this.provider.getObject(key);
  }

  headObject(key: string): Promise<HeadObjectResult> {
    return this.provider.headObject(key);
  }

  deleteObject(key: string): Promise<void> {
    return this.provider.deleteObject(key);
  }

  copyObject(input: CopyObjectInput): Promise<void> {
    return this.provider.copyObject(input);
  }

  objectExists(key: string): Promise<boolean> {
    return this.provider.objectExists(key);
  }

  verifyChecksum(
    key: string,
    expectedSha256?: string,
  ): Promise<VerifyChecksumResult> {
    return this.provider.verifyChecksum(key, expectedSha256);
  }

  listObjects(prefix: string): Promise<ListedStorageObject[]> {
    return this.provider.listObjects(prefix);
  }

  listObjectsPage(
    prefix: string,
    options?: ListObjectsPageOptions,
  ): Promise<ListObjectsPageResult> {
    return this.provider.listObjectsPage(prefix, options);
  }

  checkHealth(): Promise<StorageHealthResult> {
    return this.provider.healthCheck();
  }
}
