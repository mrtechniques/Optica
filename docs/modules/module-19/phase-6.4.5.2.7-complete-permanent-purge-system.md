# OPTICA — Module 19 Phase 6.4.5.2.7
# Complete Permanent Document Purge System, Recovery, Integration & Final Acceptance

**Classification:** **IMPLEMENTED WITH LIMITATIONS**
*(Backend permanent purge workflow, durable task/version tracking, tombstones, DB-level audit immutability, quota reconciliation, BullMQ router integration, tenant UI, and PostgreSQL E2E/concurrency tests are implemented and verified. Live OCI Object Storage compatibility, live Redis/BullMQ purge-worker execution, and live Browser UAT were not executed in this session, and default `next build` Turbopack failed on Windows host loopback `EACCES 127.0.0.1:62771` while `next build --webpack` succeeded. Production purge execution remains disabled by default.)*

---

## 1. Architecture & Lifecycle Diagram

```
[Document: DELETED]
   │  (Eligibility: DELETED, retention ASSIGNED & expired, lockedMin expired,
   │   no active legal holds, linkGuard ok, no active sessions/reservations/attempts,
   │   no pending scans, no integrity mismatch, no reconciliation issues)
   ▼
[DocumentPurgeRequest: REQUESTED] ──(reject / expire / cancel)──► [REJECTED | EXPIRED | CANCELLED]
   │  (Independent approver when requiresLegalReview=true; expiry & eligibility re-checked)
   ▼
[DocumentPurgeRequest: APPROVED] ──► [Document: DELETION_PENDING]
   │  (Cancel before physical deletion ──► task CANCELLED, Document returns to DELETED)
   ▼
[DocumentPurgeTask: PENDING] (gracePeriodEndsAt; 1 active task/doc partial unique index)
   │  (FOR UPDATE SKIP LOCKED + claimToken + leaseExpiresAt)
   ▼
[DocumentPurgeTask: CLAIMED -> IN_PROGRESS]
   │  (Revalidate eligibility + legal holds + expiry; if failed ──► BLOCKED)
   │  (Per-version outside DB TX: shared-ref check -> deleteObject -> headObject absent)
   ├── Timeout / Ambiguous I/O ──► [UNCERTAIN_STORAGE] (quota NOT released)
   ├── Provider Unavailable ─────► [FAILED_RETRYABLE]  (backoff nextRetryAt)
   └── All versions resolved (DELETED | ALREADY_MISSING | SKIPPED_SHARED_REFERENCE)
          │
          ▼  (Quota Lock -> Legal Hold Locks -> Task/Request FOR UPDATE -> Document FOR UPDATE)
     [DocumentPurgeTask: COMPLETED] + [Quota Released Once] + [Document: PURGED (Tombstone)]
```

---

## 2. Schema & Migration Details

- **Migration:** `0036_module19_permanent_purge_tasks` (deployed cleanly to both `Optica` and `Optica_test`; 36 migrations applied).
- **Enum updates:**
  - `DocumentStatus`: added `PURGED`.
  - `DocumentPurgeTaskStatus`: `PENDING`, `CLAIMED`, `IN_PROGRESS`, `PARTIALLY_COMPLETED`, `FAILED_RETRYABLE`, `UNCERTAIN_STORAGE`, `COMPLETED`, `CANCELLED`, `BLOCKED`.
  - `DocumentPurgeVersionOutcome`: `PENDING`, `DELETED`, `ALREADY_MISSING`, `SKIPPED_SHARED_REFERENCE`, `FAILED_RETRYABLE`, `UNCERTAIN_OUTCOME`.
- **Tombstone fields:**
  - `documents`: `purged_at`, `purged_by_task_id`, `purge_receipt_summary`.
  - `document_versions`: `purged_at`, `purge_outcome`, `purge_task_id`.
- **Durable task tables & indexes:**
  - `document_purge_tasks` with unique `purge_request_id`, partial unique index `document_purge_tasks_active_doc_key` on `(organization_id, document_id)` for active statuses, and `ON DELETE RESTRICT` to `documents` and `document_purge_requests`.
  - `document_purge_task_versions` with unique `(purge_task_id, document_version_id)` and immutable `attempt_key`.
- **DB-level audit immutability:**
  - `prevent_document_access_log_mutation()` + `trg_document_access_logs_immutable` (`BEFORE UPDATE OR DELETE ON "document_access_logs"`) matching `legal_hold_events`.

---

## 3. API & Permission Inventory

All endpoints live on `PurgeRequestController` (`@RequireModule(OPTICA_MODULE_KEYS.DOCUMENTS)`, `@Controller('documents')`):

| Method & Path | Permission | Behavior |
|---|---|---|
| `POST /api/v1/documents/:documentId/purge-requests` | `documents.purge_request.create` | Creates `REQUESTED` purge request after eligibility check |
| `GET /api/v1/documents/purge-requests` | `documents.purge_request.view` | Lists tenant purge requests |
| `GET /api/v1/documents/purge-requests/:id` | `documents.purge_request.view` | Fetches single tenant purge request |
| `POST /api/v1/documents/purge-requests/:id/approve` | `documents.purge_request.approve` | Enforces expiry, eligibility, and two-person separation; moves doc to `DELETION_PENDING` |
| `POST /api/v1/documents/purge-requests/:id/reject` | `documents.purge_request.reject` | Permanently records `REJECTED` |
| `POST /api/v1/documents/purge-requests/:id/cancel` | `documents.purge_request.cancel` | Cancels `REQUESTED` or pre-execution `APPROVED` request (reverts doc to `DELETED`) |
| `POST /api/v1/documents/purge-requests/:id/tasks` | `documents.purge_request.approve` | Creates durable `DocumentPurgeTask` + `DocumentPurgeTaskVersion` rows |
| `GET /api/v1/documents/purge-tasks` | `documents.purge_request.view` | Lists tenant purge tasks (excludes `storageKey`) |
| `GET /api/v1/documents/purge-tasks/:taskId` | `documents.purge_request.view` | Fetches task and per-version outcomes (excludes `storageKey`) |
| `POST /api/v1/documents/purge-tasks/:taskId/execute` | `documents.purge_request.approve` | Claims & executes task only when `DOCUMENT_PURGE_EXECUTION_ENABLED=true` |

---

## 4. Approval, Eligibility & Statutory Fail-Closed Rules

- **Eligibility (`PurgeEligibilityService`):** Verifies document status (`DELETED` for request/approval, `DELETION_PENDING` for task creation/execution), `retentionStatus === 'ASSIGNED'`, `retentionPolicyId != null`, expired `retentionUntil` and `retentionLockedMinimumUntil`, zero active legal holds (`LegalHoldService` across `DOCUMENT`, `CUSTOMER`, `PATIENT`, `INVOICE`, `ORGANIZATION` + `Document.legalHold`), `RetentionLinkGuardService` pass, zero active upload sessions/reservations/attempts, zero pending malware scans, `integrityStatus !== 'MISMATCH'`, zero unresolved `StorageReconciliationIssue`s, and no conflicting active `DocumentPurgeTask`.
- **Statutory fail-closed rule:** Categories without an assigned, active retention policy (`retentionStatus !== 'ASSIGNED'` or `retentionPolicyId === null`) fail closed and cannot be requested or purged. No Indian statutory retention periods were invented. Only categories explicitly assigned an approved `DocumentRetentionPolicy` whose retention period and locked minimum have expired are eligible.

---

## 5. Tombstone Strategy & Portal/Access Protection

- `Document` row is retained permanently with `status = 'PURGED'`, `purgedAt`, `purgedByTaskId`, and `purgeReceiptSummary`. Non-essential fields (`title`, `description`, `originalFileName`, `storedFileName`, `storageKey`) are scrubbed while preserving identity, retention provenance, purge requests/tasks, `DocumentAccessLog`, and `LegalHoldCase`/`LegalHoldEvent`.
- `DocumentVersion` rows retain `versionNumber`, `fileSizeBytes`, `checksumSha256`, `scannedAt`, `purgedAt`, `purgeOutcome`, `purgeTaskId` with scrubbed `storageKey = 'PURGED:' + id` and `originalFileName = 'PURGED'`.
- `DocumentAccessService` and `CustomerPortalDocumentsService` block `'PURGED'` documents on staff access, downloads, previews, and previously issued portal HMAC tokens.

---

## 6. Worker, Recovery, Lock Hierarchy & Quota Accounting

- **Single BullMQ Router:** `DocumentPurgeProcessor` is routed inside `DocumentOperationsProcessor` for job `document-permanent-purge` (`QUEUE_NAMES.DOCUMENT_OPERATIONS`). `DocumentPurgeScheduler` is disabled by default (`DOCUMENT_PURGE_EXECUTION_ENABLED=false`, `DOCUMENT_PURGE_SCHEDULER_ENABLED=false`).
- **Claim Fencing & Recovery:** `claimTaskById` uses `FOR UPDATE SKIP LOCKED` + `claimToken` + `leaseExpiresAt`. `renewLease` checks `claimToken` before each version. Stale workers receive `LEASE_LOST` and cannot mutate versions or release quota.
- **Physical Deletion Outside DB TX:** Per-version shared-reference checks run in short DB transactions; `deleteObject` and `headObject` run outside transactions; `StorageObjectNotFoundError` resolves idempotently as `ALREADY_MISSING`; timeouts/unknown errors transition to `UNCERTAIN_STORAGE` without releasing quota.
- **Canonical Lock Hierarchy (Finalization):**
  1. `StorageQuotaService.withOrganizationQuotaLock` (`document_storage_usage` row)
  2. `LegalHoldService.acquireDocumentScopeLocksInTx` (`ORGANIZATION -> CUSTOMER -> PATIENT -> INVOICE -> DOCUMENT` advisory locks)
  3. `document_purge_tasks FOR UPDATE` / `document_purge_requests FOR UPDATE`
  4. `documents FOR UPDATE`
- **Quota Reconciliation:** `ReconciliationQuotaService` excludes `PURGED` documents and `purgedAt IS NOT NULL` versions; `compareOrganizationQuotaBigInt` verified `hasDrift: false` after full purge.

---

## 7. Frontend Integration

- Added `apps/web/src/lib/documents-purge-api.ts` and `apps/web/src/app/organization/documents/purge-requests/page.tsx` using `WorkspaceShell` and `apiRequest`.
- Supports listing deletion requests and purge tasks, creating requests for soft-deleted documents, displaying eligibility failure reasons, approving/rejecting/cancelling with mandatory reasons, queueing purge tasks, and hiding unauthorized actions via `OPTICA_PERMISSIONS` while enforcing all permissions on the backend.
- Note: OPTICA does not yet have a full general document-browser UI under `/organization/documents`; this page provides the complete governance/purge workflow cleanly integrated with the existing shell.

---

## 8. Verification Results

- **Unit Tests (`pnpm --filter api test --testPathPatterns=modules/documents`):** **15/15 suites passed (97 passed, 1 pre-existing skipped, 0 failed)**. Includes `purge-request.service.spec.ts` (9/9) and `purge-task.service.spec.ts` (6/6).
- **PostgreSQL E2E & Concurrency (`pnpm --filter api test:e2e --testPathPatterns=documents- --runInBand`):** **21/23 suites passed, 2 pre-existing skipped (92 passed, 5 skipped, 0 failed)**. Includes `documents-purge-requests.e2e-spec.ts` (5/5) and `documents-permanent-purge.e2e-spec.ts` (6/6) covering full purge, `LocalStorageProvider` deletion, quota reconciliation, cancel-after-approval, shared-key protection, missing-object idempotency, concurrent claims & stale-worker fencing, post-approval legal hold blocking, and PostgreSQL `document_access_logs` immutability trigger.
- **API Lint (`pnpm --filter api lint`):** **0 errors** (1 pre-existing warning in `clamav-scanner.adapter.ts`).
- **API Typecheck (`pnpm --filter api typecheck`):** **Passed (exit 0)**.
- **API Production Build (`pnpm --filter api build`):** **Passed (exit 0)**.
- **Prisma Validate (`pnpm --filter api prisma:validate`):** **Passed (exit 0)**.
- **Web Lint (`pnpm --filter web lint`):** **Passed (exit 0)**.
- **Web Typecheck (`pnpm --filter web typecheck`):** **Passed (exit 0)**.
- **Web Production Build:** Default `next build` (Turbopack) failed in this Windows host environment with `connect EACCES 127.0.0.1:62771`; `pnpm --filter web exec next build --webpack` **Passed (exit 0, 236/236 routes generated)**.
- **Database Migration Status:** `prisma migrate status` confirmed **36 migrations up to date** on both `Optica` and `Optica_test`.
- **Not Executed:** Live OCI Object Storage compatibility tests (no OCI credentials/bucket configured), live Redis/BullMQ purge-worker execution test, and live Browser UAT.

---

## 9. Operational Safeguards & Production Activation Requirements

- `DOCUMENT_PURGE_EXECUTION_ENABLED` defaults to `false`; `DOCUMENT_PURGE_SCHEDULER_ENABLED` defaults to `false`.
- Operators can inspect pending, blocked, retrying, and uncertain tasks via `GET /api/v1/documents/purge-tasks?status=...` and `GET /api/v1/documents/purge-requests` without exposing storage keys or clinical document contents.
- **Before enabling in production:**
  1. Complete live OCI Object Storage `deleteObject` + `headObject` compatibility acceptance if `DOCUMENT_STORAGE_PROVIDER=s3`.
  2. Complete live Redis/BullMQ worker execution test for `document-permanent-purge`.
  3. Explicitly set `DOCUMENT_PURGE_EXECUTION_ENABLED=true`, `DOCUMENT_PURGE_GRACE_PERIOD_MS` (e.g., `86400000`), and `DOCUMENT_PURGE_SCHEDULER_ENABLED=true` only after operational sign-off.
