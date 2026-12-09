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

## Phase 4.1 — Upload Pipeline Hardening & Consistency Corrections

### Schema & Additive Migration (`0021_module19_upload_lease_and_recovery`)
- Added `leaseOwnerToken`, `leaseExpiresAt`, and `cleanupPending` to `DocumentUploadSession` with indexes `(status, leaseExpiresAt)` and `(organizationId, cleanupPending)`.

### ZIP EOCD & Central Directory Validation (`zip-ooxml.validator.ts`)
- Parses ZIP EOCD and Central Directory headers with zero decompression and bounded reads (`<= 25 MiB` upload cap).
- Enforces single-disk archives, valid CD offsets, no encryption flags, no path-traversal entry names, duplicate critical-entry rejection, entry-count (`10,000`), uncompressed size (`100 MiB`/entry, `250 MiB` total), and compression-ratio (`100x`) limits, and verifies `[Content_Types].xml` + `word/document.xml` (DOCX) or `xl/workbook.xml` (XLSX).

### Upload Lease, Orphan Recovery & Reconciliation
- `DocumentUploadService` claims `RESERVED -> UPLOADING` with a unique `leaseOwnerToken` and `2`-minute renewable `leaseExpiresAt`, renews during streaming, and verifies lease ownership before committing `Document`.
- `UploadCleanupService` expires `RESERVED` sessions past `expiresAt`, recovers stale `UPLOADING` sessions only after `leaseExpiresAt <= now` (never interrupting active leases), and retries `cleanupPending = true` deletions after confirming the key is unreferenced in `documents` and `document_versions`.
- `StorageReconciliationService` defaults to `dryRun: true`, compares `storageService.listObjects` against `documents`, `document_versions`, and active `document_upload_sessions`, preserves grace-period and legal-hold objects, and deletes only confirmed unreferenced orphans within the organization.

### Idempotency & Checksum Error Semantics
- `UploadSessionService.computeRequestHash` hashes all normalized DTO fields (`organizationId`, `branchId`, `visibility`, `description`, and all 12 target entity IDs) deterministically and handles concurrent `P2002` conflicts safely.
- Client `StorageChecksumMismatchError` maps to HTTP `400 Bad Request` (`code: 'CHECKSUM_MISMATCH'`) without exposing storage keys or filesystem paths.

## Phase 4.2 — Concurrency, Storage Isolation & Reliability Fixes

### Migration (`0022_module19_upload_attempt_isolation`)
- Added `document_upload_attempts` (`DocumentUploadAttempt`) with unique `lease_owner_token` and `storage_key`, plus `quota_committed` and `quota_released` flags on `document_upload_sessions`.

### Physical Storage Attempt Isolation & Lease Abort
- Every `uploadToSession` attempt generates a unique `attemptStorageKey` and `DocumentUploadAttempt` record; stale worker compensation deletes only its own `attemptStorageKey`, preventing deletion or overwrite of reclaimed attempts.
- Failed `renewUploadLease` calls during streaming immediately abort the `Transform` stream and prevent finalization.

### Snapshot-Consistent Reconciliation & Quota Guards
- `StorageReconciliationService.loadConsistentReferences` runs inside `Prisma.TransactionIsolationLevel.RepeatableRead` and performs a final point-in-time check (`isKeyReferencedPointInTime`) before deleting any object.
- `StorageQuotaService.commitStorageForSession` and `releaseReservationForSession` enforce single-commit and single-release semantics atomically at the database level via `quotaCommitted` / `quotaReleased`.

### Bounded OOXML Validation Concurrency & Memory Analysis
- `OoxmlValidationSemaphore` limits concurrent 25 MiB OOXML validations per process (`maxConcurrent: 4`, `maxQueueSize: 16`, `queueTimeoutMs: 10,000 ms`, `AbortSignal` support).
- **Per-Process Peak Memory**: `4` concurrent × `25 MiB` = `100 MiB` raw buffers (~`120–130 MiB` with V8/stream overhead); across `N` API replicas, total peak memory is `N × ~125 MiB`. (This semaphore is per-process, not globally distributed.)

## Phase 5 — Secure Document Retrieval, Access Control, Versioning & Lifecycle

### Retrieval, Download & Preview (`DocumentRetrievalService`, `DocumentAccessService`, `DocumentsController`)
- Staff endpoints under `/api/v1/documents`:
  - `GET /api/v1/documents` (`documents.view`)
  - `GET /api/v1/documents/audit` (`documents.audit.view`)
  - `GET /api/v1/documents/:id` (`documents.view`)
  - `GET /api/v1/documents/:id/download` (`documents.download`)
  - `GET /api/v1/documents/:id/preview` (`documents.preview` — allowlists PDF, JPEG, PNG, WebP, TXT only; blocks HTML/SVG/DOCX/XLSX with `415 Unsupported Media Type` and sets `Content-Security-Policy: sandbox; default-src 'none'`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`)
- Enforces org isolation, branch restrictions (`BRANCH`), `PRIVATE` owner checks, clinical privacy (`CLINICAL_RESTRICTED` / `patientId` requires `clinic.*` view permissions), and blocks `DELETED`, `DELETION_PENDING`, `QUARANTINED`, `INFECTED`, `FAILED`, `UPLOADING`, `PENDING_SCAN`.

### Version Management & Lifecycle (`DocumentVersionService`, `DocumentLifecycleService`)
- `GET /api/v1/documents/:id/versions`, `POST /api/v1/documents/:id/versions`, `POST /api/v1/documents/:id/versions/:versionNumber/restore`, `GET /api/v1/documents/:id/versions/:versionNumber/download`.
- Historical versions remain immutable; restoring creates a new version via `storageService.copyObject` inside a row-locked (`FOR UPDATE`) transaction.
- `POST /api/v1/documents/:id/archive`, `POST /api/v1/documents/:id/restore`, `DELETE /api/v1/documents/:id` (enforces `legalHold` and `retentionUntil`).

### Module 16 Customer Portal Streaming (`CustomerPortalDocumentsService`, `CustomerPortalController`)
- Preserves `GET /api/v1/portal/documents/:id/access` JSON contract while adding `GET /api/v1/portal/documents/:id/stream?token=...` with `timingSafeEqual` HMAC-SHA256 verification bound to `(organizationId, customerId, documentId, versionNumber, 'STREAM', expiresAt)` and retrieval-time re-authorization (`assertPatientAccess` / `DocumentShare`).
