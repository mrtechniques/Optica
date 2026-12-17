# OPTICA — MODULE 19 FINAL COMPLETION REPORT
## Document & File Management System

**Final Classification:** **COMPLETE WITH EXTERNAL LIMITATIONS**  
*(All Module 19 backend, schema, security, retention, legal-hold, deletion approval, permanent purge, storage reconciliation, ClamAV, BullMQ router, and Next.js frontend functionality is implemented and verified via unit, PostgreSQL E2E/concurrency, live Redis/BullMQ, and live ClamAV tests. Live OCI Object Storage compatibility and live Browser UAT were not executed in this run; default Next.js Turbopack `next build` hit Windows host loopback `EACCES 127.0.0.1:62771` while `next build --webpack` succeeded with 240/240 routes. Production purge execution remains disabled by default.)*

---

## 1. Complete Architecture Overview

OPTICA Module 19 provides a centralized, multi-tenant, provider-independent document & file management infrastructure integrated across the NestJS 11 modular monolith (`apps/api/src/modules/documents/`), PostgreSQL 18 + Prisma 6 (`apps/api/prisma/schema.prisma`), BullMQ + Redis (`QUEUE_NAMES.DOCUMENT_OPERATIONS`), ClamAV TCP `INSTREAM` scanning, and Next.js 16 App Router (`apps/web/src/app/organization/documents/`).

### Key Subsystems
1. **Upload Pipeline & File Validation:** Streaming upload sessions (`DocumentUploadSession`, `DocumentUploadAttempt`) with SHA-256 checksums, magic-byte signature + OOXML ZIP validation (`PDF`, `JPEG`, `PNG`, `WebP`, `DOCX`, `XLSX`, `CSV`, `TXT`), concurrency-bounded OOXML semaphore, quota reservation, lease fencing, and uncertain-I/O tombstones.
2. **Storage Abstraction:** `IStorageProvider` implemented by `LocalStorageProvider` (atomic temp-write + rename, path-traversal guards) and `S3StorageProvider` (AWS SDK v3, `ContentLength` + `x-amz-decoded-content-length`, `DOCUMENT_S3_REQUEST_TIMEOUT_MS`), exposed via `DocumentStorageService` without leaking raw `storageKey`s or credentials to tenants.
3. **Retrieval, Security & Customer Portal:** `DocumentAccessService`, `DocumentRetrievalService`, and `CustomerPortalDocumentsService` enforce tenant isolation, branch visibility, `CLINICAL_RESTRICTED` authorization (`clinic.view_patient_clinical` exclusively), exact-version malware + SHA-256 verification on both download and preview, signed HMAC portal tokens, and immediate denial for `DELETED`, `DELETION_PENDING`, `QUARANTINED`, and `PURGED` documents.
4. **Versioning:** Upload new version, restore historical version, immutable version metadata, `DocumentStorageReservation` fencing, and version-level scan tracking.
5. **Retention Policy Engine:** Versioned platform & organization policies (`DocumentRetentionPolicy`), anchor types, longest-wins evaluation, locked minimum retention (`retentionLockedMinimumUntil`), provenance tracking, recomputation, and fail-closed behavior for unassigned/missing-anchor categories (no invented Indian statutory periods).
6. **Legal Hold Management:** `LegalHoldCase` + append-only `LegalHoldEvent` (DB trigger `trg_legal_hold_events_immutable`) across 5 scopes (`DOCUMENT`, `CUSTOMER`, `PATIENT`, `INVOICE`, `ORGANIZATION`), canonical advisory lock hierarchy, and `Document.legalHold` cache synchronization.
7. **Deletion Approval & Permanent Purge:** `DocumentPurgeRequest` (two-person separation when `requiresLegalReview=true`, expiry enforcement, pre-execution cancellation revert) -> `DocumentPurgeTask` & `DocumentPurgeTaskVersion` (durable `FOR UPDATE SKIP LOCKED` claims, `claimToken` lease fencing, shared-storage-key protection, out-of-transaction deletion + `headObject` verification, `UNCERTAIN_STORAGE` / `FAILED_RETRYABLE` recovery) -> terminal `PURGED` tombstone + single-release quota accounting + DB trigger `trg_document_access_logs_immutable`.
8. **Storage Integrity & Background Workers:** Single `DocumentOperationsProcessor` router on `QUEUE_NAMES.DOCUMENT_OPERATIONS` dispatching `document-upload-cleanup`, `document-storage-reconciliation`, `document-malware-scan`, and `document-permanent-purge`. Schedulers and purge execution remain disabled by default.

---

## 2. Database & Migration History

Both `Optica` and `Optica_test` are cleanly at **36 migrations** (`Database schema is up to date!`), including Module 19 migrations through:
- `0019_module19_document_file_management` through `0033_*` (storage, upload attempts, reservations, scan metadata, retention policies)
- `0034_module19_legal_hold_cases` (`LegalHoldCase`, `LegalHoldEvent`, `trg_legal_hold_events_immutable`)
- `0035_module19_purge_requests_approval` (`DocumentPurgeRequest`, active-document partial unique index `document_purge_requests_active_doc_key`)
- `0036_module19_permanent_purge_tasks` (`DocumentStatus.PURGED`, `DocumentPurgeTask`, `DocumentPurgeTaskVersion`, tombstone columns on `documents` & `document_versions`, `document_purge_tasks_active_doc_key`, `trg_document_access_logs_immutable`)

---

## 3. API & Permission Inventory

- **Overview & Directory:** `GET /api/v1/documents/overview`, `GET /api/v1/documents` (server-side search, `categoryCode`, `status`, `retentionStatus`, `mimeType`, `uploadedById`, `customerId`, `branchId`, `dateFrom`, `dateTo`, `sortBy`, `sortOrder`, pagination), `GET /api/v1/documents/audit`, `GET /api/v1/documents/:id`, `GET /api/v1/documents/:id/download`, `GET /api/v1/documents/:id/preview`
- **Upload & Versioning:** `POST /api/v1/documents/upload-sessions`, `GET /api/v1/documents/upload-sessions/:id`, `POST /api/v1/documents/upload-sessions/:id/cancel`, `POST /api/v1/documents/upload-sessions/:id/upload`, `GET /api/v1/documents/:id/versions`, `POST /api/v1/documents/:id/versions`, `POST /api/v1/documents/:id/versions/:versionNumber/restore`, `GET /api/v1/documents/:id/versions/:versionNumber/download`
- **Lifecycle:** `POST /api/v1/documents/:id/archive`, `POST /api/v1/documents/:id/restore`, `DELETE /api/v1/documents/:id`
- **Retention & Legal Holds:** `GET/POST /api/v1/documents/retention-policies`, `PATCH /api/v1/documents/retention-policies/:policyId`, `POST /api/v1/documents/retention-policies/:policyId/deactivate`, `POST /api/v1/documents/:documentId/retention/recompute`, `GET/POST /api/v1/documents/legal-holds`, `GET /api/v1/documents/legal-holds/:id`, `POST /api/v1/documents/legal-holds/:id/extend|release`, `GET /api/v1/documents/legal-holds/:id/events`
- **Deletion Requests & Purge Tasks:** `POST /api/v1/documents/:documentId/purge-requests`, `GET /api/v1/documents/purge-requests`, `GET /api/v1/documents/purge-requests/:id`, `POST /api/v1/documents/purge-requests/:id/approve|reject|cancel|tasks`, `GET /api/v1/documents/purge-tasks`, `GET /api/v1/documents/purge-tasks/:taskId`, `POST /api/v1/documents/purge-tasks/:taskId/execute`
- **Reconciliation & Platform Ops:** `GET/POST /api/v1/documents/reconciliation`, `GET /api/v1/documents/reconciliation/:id`, `GET /api/v1/documents/reconciliation/:id/issues`, `POST /api/v1/documents/reconciliation/:id/cancel`, plus `/api/v1/platform/documents/*` endpoints.

---

## 4. Frontend Page Inventory (`apps/web`)

Integrated into `WorkspaceShell` (`Documents` nav item guarded by `DOCUMENTS_VIEW`):
- [page.tsx](file:///d:/CODES/OPTICA/apps/web/src/app/organization/documents/page.tsx) (`/organization/documents`): Overview KPIs, upload panel, server-side search/filter/sort/pagination directory.
- [page.tsx](file:///d:/CODES/OPTICA/apps/web/src/app/organization/documents/[documentId]/page.tsx) (`/organization/documents/[documentId]`): Metadata, retention & legal-hold summary, preview iframe, download, archive/restore/soft-delete, version upload & restore, access audit log.
- [page.tsx](file:///d:/CODES/OPTICA/apps/web/src/app/organization/documents/retention/page.tsx) (`/organization/documents/retention`): Retention policy listing & creation, legal hold directory with scope/status filters, place/extend/release hold, immutable event history.
- [page.tsx](file:///d:/CODES/OPTICA/apps/web/src/app/organization/documents/purge-requests/page.tsx) (`/organization/documents/purge-requests`): Deletion request creation, 2-person approval/reject/cancel, purge task queue & progress/status.
- [page.tsx](file:///d:/CODES/OPTICA/apps/web/src/app/organization/documents/storage/page.tsx) (`/organization/documents/storage`): Storage utilization, quota capacity, pending scans/uploads, reconciliation reports & sanitized incident viewer.
- API clients: [documents-api.ts](file:///d:/CODES/OPTICA/apps/web/src/lib/documents-api.ts), [documents-purge-api.ts](file:///d:/CODES/OPTICA/apps/web/src/lib/documents-purge-api.ts), [documents-nav.tsx](file:///d:/CODES/OPTICA/apps/web/src/components/documents/documents-nav.tsx).

---

## 5. Verification Results

- **Module 19 Unit Tests (`pnpm --filter api test --testPathPatterns=modules/documents`):** **15/15 suites passed (97 passed, 1 pre-existing skipped, 0 failed)**.
- **Module 19 PostgreSQL E2E & Concurrency (`pnpm --filter api test:e2e --testPathPatterns=documents- --runInBand`):** **21/23 suites passed, 2 env-gated live suites skipped (92 passed, 5 skipped, 0 failed)**.
- **Live Redis + BullMQ Worker E2E (`documents-live-bullmq-workers.e2e-spec.ts` with `RUN_LIVE_REDIS_E2E=true`):** **2/2 passed** against `optica-m19-redis-test` (`127.0.0.1:6380`) + `Optica_test`.
- **Live ClamAV + BullMQ Worker E2E (`documents-live-clamav-worker.e2e-spec.ts` with `RUN_LIVE_CLAMAV_E2E=true`):** **3/3 passed** against `optica-m19-clamav-test` (`127.0.0.1:3310`) + `optica-m19-redis-test` (`127.0.0.1:6380`) + `Optica_test`.
- **API Lint / Typecheck / Build / Prisma Validate:** `api lint` (**0 errors**, 1 pre-existing warning), `api typecheck` (**passed**), `api build` (**passed**), `api prisma:validate` (**passed**).
- **Web Lint / Typecheck / Build:** `web lint` (**0 errors**, 2 unused-setter warnings), `web typecheck` (**passed**), `pnpm --filter web exec next build --webpack` (**passed, 240/240 routes generated**; default Turbopack `next build` failed on Windows loopback `connect EACCES 127.0.0.1:62771`).
- **Database Migration Status:** Both `Optica` and `Optica_test` confirmed at **36 migrations**, `Database schema is up to date!`.

---

## 6. External Limitations & Production Deployment Requirements

1. **OCI Object Storage (`NOT LIVE VERIFIED`):** No OCI Object Storage credentials or test bucket were configured in this environment. Do not enable `DOCUMENT_STORAGE_PROVIDER=s3` with `DOCUMENT_PURGE_EXECUTION_ENABLED=true` against OCI until live OCI compatibility testing passes.
2. **Live Browser UAT (`DEFERRED BY USER`):** Browser UAT was deferred at user request (`test the website can be done at last`). Run live end-to-end browser verification on `/organization/documents/*` before production rollout.
3. **Production Flags (Safe Defaults):** `DOCUMENT_PURGE_EXECUTION_ENABLED=false`, `DOCUMENT_PURGE_SCHEDULER_ENABLED=false`, `DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED=false`, `DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED=false`. Enable only after live OCI/worker/UAT sign-off.
