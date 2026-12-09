# Document Storage Architecture (Module 19 — Phase 3)

## 1. Provider Abstraction & Dependency Injection
- Business logic depends on `DocumentStorageService` and the `DOCUMENT_STORAGE_PROVIDER` injection token (`IStorageProvider`) defined in `apps/api/src/modules/documents/storage/interfaces/storage-provider.interface.ts`.
- `StorageProviderFactory` selects `LocalStorageProvider` (`DOCUMENT_STORAGE_PROVIDER=local`) or `S3StorageProvider` (`DOCUMENT_STORAGE_PROVIDER=s3`) at startup based on validated environment variables.

## 2. Object-Key Security
- `StorageKeyService` generates immutable, opaque, tenant-partitioned keys: `{organizationId}/{yyyy}/{mm}/v{versionNumber}-{uuid}[.{ext}]`.
- Customer/patient names, phone numbers, and user-supplied filenames are never used in object keys.
- `normalizeAndValidateKey` and `assertKeyBelongsToOrganization` reject path traversal (`..`), absolute paths, backslashes, null bytes, and cross-tenant key operations.

## 3. Storage Providers
- **LocalStorageProvider** (`apps/api/src/modules/documents/storage/providers/local-storage.provider.ts`):
  - Stores objects under `DOCUMENT_LOCAL_STORAGE_ROOT` (default `apps/api/storage`, outside `apps/web/public`).
  - Streams writes to a temporary file (`*.tmp-{uuid}`), verifies SHA-256, and atomically renames (`fs.rename`) to prevent partial writes from appearing complete.
  - Enforces directory/symlink checks (`fs.lstat` / `fs.realpath`) to prevent symlink escapes.
- **S3StorageProvider** (`apps/api/src/modules/documents/storage/providers/s3-storage.provider.ts`):
  - Uses `@aws-sdk/client-s3` for AWS S3, Cloudflare R2, MinIO, or compatible endpoints.
  - Enforces private buckets (never sets public ACLs), optional `ServerSideEncryption`, and streaming `GetObject`/`PutObject`.

## 4. SHA-256 Integrity Verification
- SHA-256 is computed on write streams and compared against `expectedSha256` when provided.
- `verifyChecksum` streams stored objects through `crypto.createHash('sha256')` rather than trusting S3 `ETag` values.
- Objects without an independent `expectedSha256` return `UNVERIFIED` rather than `VERIFIED`.

## 5. Scanner Integration Boundary
- `IMalwareScannerAdapter` (`storage.types.ts`) defines the scanner boundary.
- When `DOCUMENT_SCANNER_PROVIDER=disabled`, `SCAN_NOT_CONFIGURED` is never mapped to `CLEAN`.
- Phase 4 policy decision required before upload/download endpoints ship: whether unscanned (`SCAN_NOT_CONFIGURED`) files are permitted in development-only mode vs blocked in production.

## 6. Storage Quota Policy Recommendation (`maxStorageMb = null`)
- `DocumentStorageUsage` remains the single authoritative byte-level counter.
- **Recommendation for `SubscriptionPlan.maxStorageMb = null`**: Treat `null` as **falling back to a platform-configured safety cap** (e.g., `PLATFORM_DEFAULT_MAX_STORAGE_MB` from `PlatformSettings`) unless the plan explicitly sets an unlimited entitlement flag, preventing unbounded storage exhaustion while supporting custom enterprise overrides in Phase 4/8.
