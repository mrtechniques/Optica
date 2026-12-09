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
} from './storage.types';

export const DOCUMENT_STORAGE_PROVIDER = Symbol('DOCUMENT_STORAGE_PROVIDER');

export interface IStorageProvider {
  readonly providerName: StorageProviderType;

  putObject(input: PutObjectInput): Promise<PutObjectResult>;

  getObject(key: string): Promise<GetObjectResult>;

  headObject(key: string): Promise<HeadObjectResult>;

  deleteObject(key: string): Promise<void>;

  copyObject(input: CopyObjectInput): Promise<void>;

  objectExists(key: string): Promise<boolean>;

  verifyChecksum(
    key: string,
    expectedSha256?: string,
  ): Promise<VerifyChecksumResult>;

  listObjects(prefix: string): Promise<ListedStorageObject[]>;

  listObjectsPage(
    prefix: string,
    options?: ListObjectsPageOptions,
  ): Promise<ListObjectsPageResult>;

  healthCheck(): Promise<StorageHealthResult>;
}
