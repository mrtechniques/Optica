# Module 19 — Document & File Management

## Phase 1 & Phase 2 Summary (Database & Domain Foundation)
- Added `OPTICA_MODULE_KEYS.DOCUMENTS` (`documents`) and 15 `documents.*` permissions in `@optica/shared`.
- Applied additive migration `0019_module19_document_file_management` to `Optica_test` and `Optica` (`DocumentCategoryConfig`, `DocumentRetentionPolicy`, `Document`, `DocumentVersion`, `DocumentShare`, `DocumentAccessLog`, `DocumentUploadSession`, `DocumentStorageUsage`, and nullable unique `documentId` links on `ClinicalDocument` and `SupplierDocument`).

## Phase 3 — Storage Infrastructure

### Storage Architecture & Provider Interface
- Implemented `DocumentStorageModule`, `DocumentStorageService`, `StorageProviderFactory`, `StorageConfigService`, `StorageKeyService`, and `IStorageProvider` under `apps/api/src/modules/documents/storage/`.
- Supported operations: `putObject`, `getObject`, `headObject`, `deleteObject`, `copyObject`, `objectExists`, `verifyChecksum`, and `healthCheck`.

### Local & S3-Compatible Providers
- **Local**: `LocalStorageProvider` streams writes via atomic temp-file rename, enforces symlink & path-traversal protection, and resolves `DOCUMENT_LOCAL_STORAGE_ROOT` (default `apps/api/storage`).
- **S3-Compatible**: `S3StorageProvider` uses `@aws-sdk/client-s3` with private bucket defaults, configurable endpoint/forcePathStyle/SSE, and typed error mapping (`NoSuchKey`, `AccessDenied`, `TimeoutError`, `NoSuchBucket`).

### Environment Variables (`apps/api/.env.example`)
- `DOCUMENT_STORAGE_PROVIDER` (`local` | `s3`, default `local`)
- `DOCUMENT_LOCAL_STORAGE_ROOT`
- `DOCUMENT_S3_ENDPOINT`, `DOCUMENT_S3_REGION`, `DOCUMENT_S3_BUCKET`, `DOCUMENT_S3_ACCESS_KEY_ID`, `DOCUMENT_S3_SECRET_ACCESS_KEY`, `DOCUMENT_S3_FORCE_PATH_STYLE`, `DOCUMENT_S3_SERVER_SIDE_ENCRYPTION`
- `DOCUMENT_SCANNER_PROVIDER` (`disabled` | `clamav`, default `disabled`)

### Security, Integrity & Failure Handling
- Keys are opaque `{orgId}/{yyyy}/{mm}/v{n}-{uuid}[.{ext}]` with zero PII.
- SHA-256 checksums are computed during streaming writes and verified without trusting S3 `ETag`.
- Typed `StorageError` hierarchy distinguishes retryable vs permanent failures without exposing server paths or credentials.
- `IMalwareScannerAdapter` boundary keeps `SCAN_NOT_CONFIGURED` distinct from `CLEAN`.
- `DocumentStorageUsage` remains untouched as the single authoritative byte counter; `maxStorageMb = null` is recommended to resolve to a platform-configured default cap in Phase 4/8.

### Known Limitations (Phase 3)
- S3 provider tests use mocked `S3Client` (live AWS S3 / R2 / MinIO integration not yet exercised without live credentials).
- Live ClamAV malware scanning is deferred to Phase 4/5.
- Upload/download HTTP endpoints, quota enforcement, and frontend pages are intentionally deferred to Phases 4–9.

## Phase 4 — Upload Pipeline, File Validation & Quota Reservation

### Schema & Additive Migration (`0020_module19_upload_session_idempotency`)
- Added `idempotencyKey`, `requestHash`, `categoryCode`, `title`, `originalFileName`, and `metadata` to `DocumentUploadSession` with `@@unique([organizationId, idempotencyKey])` so session creation is idempotent and bound to validated metadata.

### File Validation Engine (`apps/api/src/modules/documents/validation/`)
- Explicit allowlist: PDF, JPEG, PNG, WebP, DOCX, XLSX, CSV, TXT (`file-type-policy.ts`).
- `FileSignatureInspector` checks actual magic bytes, OOXML ZIP internal entries (`[Content_Types].xml`, `word/`, `xl/`), and rejects executables (`MZ`, ELF, `#!`), HTML, SVG, PHP, and binary NUL bytes.
- Streaming size enforcement (`64 KB` inspection buffer + `Transform` byte counter) prevents oversized uploads without buffering entire files in memory.

### Quota Resolution & Atomic Reservation (`StorageQuotaService`)
- `DocumentStorageUsage` is the single authoritative byte counter, updated via PostgreSQL `SELECT ... FOR UPDATE` transactions and synchronized to `SubscriptionUsageSnapshot.storageUsedMb`.
- **`maxStorageMb = null` Policy**: Resolves to `PlatformSettings.featureFlags.defaultMaxStorageMb` (fallback `1024 MiB` safety cap) unless `features.unlimitedStorage === true` is explicitly set on the plan/plan version.

### Upload Pipeline & Malware Boundary
- Endpoints (`DocumentsUploadController`):
  - `POST /api/v1/documents/upload-sessions`
  - `GET /api/v1/documents/upload-sessions/:id`
  - `POST /api/v1/documents/upload-sessions/:id/cancel`
  - `POST /api/v1/documents/upload-sessions/:id/upload`
- When `DOCUMENT_SCANNER_PROVIDER=disabled`, uploaded documents transition to `SCAN_NOT_CONFIGURED` (never `CLEAN` or `AVAILABLE`).
- `UploadCleanupService.cleanupExpiredSessions` cleans expired uncommitted sessions and releases quota reservations idempotently without touching committed documents or legal-hold objects.
