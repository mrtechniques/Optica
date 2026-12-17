# OPTICA Module 19 — Phase 6.4.5.2.5
## Deletion Approval Workflow & Permanent Purge Readiness Audit (STRICT READ-ONLY)

**Audit Date:** 2026-12-17  
**Repository:** `D:\CODES\OPTICA`  
**Baseline Migration Verified:** `0034_module19_legal_hold_cases` (clean on both `Optica` and `Optica_test`)

---

## 1. Executive Conclusion

**Classification: `NOT SAFE` (for Permanent Purge & Deletion Approval)**

OPTICA Module 19's soft-delete, retention policy engine (Phases 6.4.5.2.3–6.4.5.2.3.4), and scoped legal-hold system (Phase 6.4.5.2.4) are operational and concurrency-safe for **soft deletion (`DELETED`)**, **but the platform is NOT SAFE to execute permanent physical deletion (`PURGED`) or multi-stage deletion approval today** due to the following verified gaps:

1. **No Deletion Approval / Two-Person Workflow**: `DocumentLifecycleService.deleteDocument()` immediately soft-deletes in one step with the same `ctx.userId` recorded for both `deletionAuthorizedById` and `deletedById`; `DocumentRetentionPolicy.requiresLegalReview` is not enforced, and no transition into `DELETION_PENDING` exists.
2. **No `PURGED` Tombstone State & `ON DELETE CASCADE` Audit Destruction Risk**: `DocumentAccessLog`, `DocumentVersion`, `DocumentShare`, and `DocumentStorageReservation` all declare `onDelete: Cascade` to `Document`. Hard-deleting a `Document` row would erase its entire audit log, retention provenance history, and active uncertain-I/O tombstones.
3. **No Permanent Purge Worker or Quota Release on Committed Documents**: No service deletes committed `DocumentVersion` objects, checks cross-document/cross-version `storageKey` sharing prior to purge, or decrements `DocumentStorageUsage.usedBytes` / `fileCount` for purged documents.
4. **Unverified Live OCI Object Storage Behavior**: `S3StorageProvider` has been unit-tested (mocked SDK) and MinIO-tested in prior infrastructure phases, but **has not been live-verified against Oracle Cloud Infrastructure (OCI) Object Storage** for `DeleteObject`, `HeadObject`, or network timeout recovery.
5. **Unseeded Indian Statutory Retention Floors**: No Indian statutory retention durations are configured pending qualified legal, GST/tax, accounting, and clinical review.

---

## 2. Verified Current Baseline

| Check | Verified Evidence |
|---|---|
| `Optica` DB Migration Status | `34 migrations found in prisma/migrations`, `Database schema is up to date!` (`0034_module19_legal_hold_cases`) |
| `Optica_test` DB Migration Status | `34 migrations found in prisma/migrations`, `Database schema is up to date!` (`0034_module19_legal_hold_cases`) |
| DB Immutability Trigger | `trg_legal_hold_events_immutable` on `legal_hold_events` confirmed present in `pg_trigger` in both `Optica` and `Optica_test` |
| `DocumentStatus` Enum | `UPLOADING`, `PENDING_SCAN`, `SCAN_NOT_CONFIGURED`, `AVAILABLE`, `QUARANTINED`, `FAILED`, `ARCHIVED`, `DELETION_PENDING`, `DELETED` (no `PURGED` state) |
| Background Workers | Single router `DocumentOperationsProcessor` (`QUEUE_NAMES.DOCUMENT_OPERATIONS`) handling `document-upload-cleanup`, `document-storage-reconciliation`, and `document-malware-scan`; schedulers remain disabled by default |

### Current Lifecycle Diagram

```
  [UPLOADING] ──► [PENDING_SCAN / SCAN_NOT_CONFIGURED] ──► [AVAILABLE]
                        │                                    │      ▲
                        ▼                                    ▼      │
                  [QUARANTINED / FAILED]                [ARCHIVED] ─┘
                        │                                    │
                        └───────────────┬────────────────────┘
                                        │  deleteDocument() (1-step soft delete)
                                        │  Checks: LegalHoldCase + legacy legalHold,
                                        │          retentionStatus==='ASSIGNED', retentionUntil<=now,
                                        │          RetentionLinkGuardService
                                        ▼
                                   [DELETED]
                        (Versions, physical objects, usedBytes, fileCount retained;
                         DELETION_PENDING unused; no PURGED state or worker)
```

---

## 3. Deletion-Path Inventory (Code-Level Verified)

| Operation | Service & Method | Transaction / Locks | Storage / Quota Action | Lifecycle Bypass Risk |
|---|---|---|---|---|
| **Archive / Restore** | `DocumentLifecycleService.archiveDocument` / `restoreFromArchive` (`apps/api/src/modules/documents/lifecycle/document-lifecycle.service.ts`) | `withOrganizationQuotaLock` | Adjusts `archivedBytes` only; no physical deletion | None |
| **Soft Delete** | `DocumentLifecycleService.deleteDocument` (`apps/api/src/modules/documents/lifecycle/document-lifecycle.service.ts`) | `withOrganizationQuotaLock` → `LegalHoldService.acquireDocumentScopeLocksInTx` → `Document FOR UPDATE` | Sets `status = 'DELETED'`; decrements `archivedBytes` if previously `ARCHIVED`; **retains `usedBytes`, `fileCount`, `DocumentVersion`, and objects** | None (single soft-delete path) |
| **Upload Compensation** | `DocumentUploadService` (`apps/api/src/modules/documents/upload/document-upload.service.ts`) | Lease owner token | `deleteObject` on unfinalized attempt key + releases session `reservedBytes` | None (attempt-isolated keys) |
| **Version/Restore Compensation** | `DocumentVersionService` (`apps/api/src/modules/documents/versioning/document-version.service.ts`) | Reservation lease + recovery claim fencing | `deleteObject` on failed attempt key (or records `UNCERTAIN_LATE_WRITE` tombstone) + releases reservation | None |
| **Abandoned Upload Recovery** | `UploadCleanupRecoveryService` (`apps/api/src/modules/documents/cleanup/upload-cleanup-recovery.service.ts`) | Claim token + `FOR UPDATE SKIP LOCKED` | `deleteObject` on unfinalized attempt keys + releases session `reservedBytes` | None (skips committed `Document`/`DocumentVersion` keys) |
| **Orphan Storage Reconciliation** | `StorageReconciliationService.reconcileOrphanObjects` (`apps/api/src/modules/documents/upload/storage-reconciliation.service.ts`) | `RepeatableRead` reference snapshot + point-in-time check | `deleteObject` when `dryRun: false` and key is older than grace period and unreferenced across `Document`, `DocumentVersion`, `DocumentUploadSession`, `DocumentUploadAttempt`, `DocumentStorageReservation` | Safe (skips all referenced keys) |
| **S3 Checksum/Length Cleanup** | `S3StorageProvider.putObject` (`apps/api/src/modules/documents/storage/providers/s3-storage.provider.ts`) | In-flight upload key | `deleteObject` on newly written key after length/checksum mismatch | None |

**Result:** No existing code path can permanently purge a committed `Document` or delete a `DocumentVersion`-referenced physical object without bypassing lifecycle controls.

---

## 4. Deletion Eligibility & Legal-Hold Integration Findings

For a future deletion-approval and permanent-purge workflow to be safe, eligibility **must fail closed** unless all of the following hold inside the final approval/claim transaction:

1. **Lifecycle State**: Document is `DELETED` (and past any configured soft-delete grace period) or `DELETION_PENDING` with an approved deletion request.
2. **Retention Policy**: `retentionStatus === 'ASSIGNED'`, `retentionUntil !== null`, `retentionUntil <= now`, and `retentionLockedMinimumUntil <= now`. Any `UNASSIGNED`, `PENDING_ANCHOR`, or `AMBIGUOUS` state **must block**.
3. **Legal Holds (All 5 Scopes)**: `LegalHoldService.findActiveHoldsForDocumentInTx()` returns `0` rows (checking `DOCUMENT`, `CUSTOMER`, `PATIENT`, `INVOICE`, and `ORGANIZATION`) AND legacy `Document.legalHold === false`.
   - *Verified edge case*: If a soft-deleted document has `customerId = null`, `patientId = null`, or `salesInvoiceId = null`, `ORGANIZATION` and `DOCUMENT` holds still protect it; however, `CUSTOMER`/`PATIENT`/`INVOICE` holds only match documents carrying those foreign keys. Association updates (if ever added) must sync under scope locks.
4. **Active Business Links**: `RetentionLinkGuardService.evaluateLinkedRecordEligibility()` passes (no `ISSUED` `SalesInvoice`, active `PurchaseOrder`, `DRAFT`/`PENDING_INSPECTION` `GoodsReceivedNote`, open `ClinicalEncounter`, or non-terminal `SpectacleOrder`), plus any domain-level accounting period lock checks (`AccountingPeriod`).
5. **In-Flight Operations & Tombstones**: No active `DocumentUploadSession`, no `DocumentStorageReservation` in `RESERVED`/`IN_PROGRESS`/`FAILED_CLEANUP_PENDING`/`UNCERTAIN_LATE_WRITE` for that document, and no `PENDING` malware scan (`DocumentVersion.scanStatus === 'PENDING'`).
6. **Reconciliation & Integrity**: No unresolved `StorageReconciliationIssue` indicating missing/mismatched/uncertain storage state for that document.
7. **Shared Storage-Key Check**: Before deleting any `DocumentVersion.storageKey`, verify `COUNT(*) === 0` in `document_versions` (excluding the purging document's versions), `document_upload_sessions`, `document_upload_attempts`, and `document_storage_reservations`.

---

## 5. Database Relationships & Audit-History Preservation Findings

| Table / FK to `Document` | Current `onDelete` | Impact if `Document` Row Were Hard-Deleted |
|---|---|---|
| `DocumentVersion.documentId` | `Cascade` | Deletes version checksums and scan evidence (acceptable only *after* physical objects are verified deleted and purge tombstone recorded, or retained as scrubbed metadata) |
| `DocumentShare.documentId` | `Cascade` | Deletes sharing/revocation audit context |
| `DocumentAccessLog.documentId` | `Cascade` | **CRITICAL**: Destroys the entire access, scan, retention evaluation (`RETENTION_EVALUATED`), legal-hold, and deletion audit trail |
| `DocumentStorageReservation.documentId` | `Cascade` | **CRITICAL**: Destroys `UNCERTAIN_LATE_WRITE` / cleanup tombstones if any exist |
| `DocumentUploadSession.documentId` | `SetNull` | Orphaned session reference |
| `ClinicalDocument.documentId` | `SetNull` | Preserves clinical record row while detaching central document link |
| `SupplierDocument.documentId` | `SetNull` | Preserves supplier record row while detaching central document link |
| `LegalHoldCase` / `LegalHoldEvent` | No FK to `Document`; `LegalHoldEvent -> LegalHoldCase` is `Restrict` + DB trigger | Survives `PURGED` tombstone cleanly |

**Conclusion:** Permanent purge **must NOT execute `DELETE FROM documents`**. Instead, `Document` must transition to a terminal **`PURGED`** tombstone status (scrubbing optional sensitive filename/title fields if required by privacy policy, while preserving `id`, `organizationId`, `documentNumber`, `retentionProvenance`, `purgedAt`, `purgedById`, and keeping `DocumentAccessLog` intact), accompanied by an append-only `DocumentPurgeRecord` / `DocumentPurgeTask` log.

---

## 6. Storage Provider Safety Assessment

- **`LocalStorageProvider` (`apps/api/src/modules/documents/storage/providers/local-storage.provider.ts`)**:
  - `deleteObject(key)` normalizes and resolves safe path within storage root and treats `StorageObjectNotFoundError` (`ENOENT`) as idempotent success.
  - Verified in unit tests and local-storage E2E tests.
- **`S3StorageProvider` (`apps/api/src/modules/documents/storage/providers/s3-storage.provider.ts`)**:
  - `deleteObject(key)` sends `DeleteObjectCommand` and treats `StorageObjectNotFoundError` as idempotent success; timeouts and transient errors map to `StorageTimeoutError` / `StorageProviderUnavailableError`.
  - **Verification boundary**: Unit-tested with mocked AWS SDK v3 and MinIO-tested in Phase 6.4.4.2.1; **not yet live-verified against Oracle Cloud Infrastructure (OCI) Object Storage** S3-compatible API.
- **Partial Multi-Version Deletion & Crash Recovery**:
  - A document with `N` versions (`v1..vN`) can fail mid-purge (e.g., `v1` deleted, `v2` times out).
  - Quota (`usedBytes`, `fileCount`) **must not** be decremented until **all** version objects are confirmed deleted (or confirmed unreferenced/absent via `objectExists === false`), and must be decremented **exactly once** under `withOrganizationQuotaLock` guarded by a durable purge-claim token.
  - `ReconciliationQuotaService.compareOrganizationQuotaBigInt` (`apps/api/src/modules/documents/reconciliation/reconciliation-quota.service.ts`) must exclude `PURGED` documents/versions from `usedBytes` and `fileCount` once implemented.

---

## 7. Severity-Ranked Findings Summary

| Severity | Finding |
|---|---|
| **CRITICAL** | No deletion-approval / two-person workflow (`requiresLegalReview` ignored; `DELETION_PENDING` unused; single actor soft-deletes immediately). |
| **CRITICAL** | `DocumentAccessLog` and `DocumentStorageReservation` use `onDelete: Cascade` to `Document`, requiring a `PURGED` tombstone design (never hard-deleting `Document`). |
| **HIGH** | No durable purge task, per-version physical-deletion tracking, shared `storageKey` reference guard, or `usedBytes`/`fileCount` purge release. |
| **HIGH** | `S3StorageProvider` `DeleteObject` / `HeadObject` / timeout recovery has not been live-verified against OCI Object Storage. |
| **MEDIUM** | Unseeded Indian statutory retention floors (requires qualified legal, GST, accounting, and clinical review). |
| **MEDIUM** | Documents without `customerId`/`patientId`/`salesInvoiceId` rely on `DOCUMENT` or `ORGANIZATION` hold scopes; future FK reassociation paths must acquire scope locks. |

---

## 8. Recommended Future Deletion-Approval & Purge Architecture

### Proposed Lifecycle States
1. `DELETED` (soft-deleted, grace period active/expired)
2. `DELETION_PENDING` (deletion request approved; durable `DocumentPurgeTask` created and queued on single `DocumentOperationsProcessor` via job `document-permanent-purge`)
3. `PURGED` (terminal tombstone; all unshared version objects verified absent; `usedBytes` and `fileCount` decremented once; `DocumentAccessLog` and `LegalHoldEvent` preserved)

### Proposed Workflow Stages
1. **Request (`POST /documents/:id/purge-requests`)**: Authorized requester creates `DocumentPurgeRequest` (`PENDING_APPROVAL`) with mandatory reason; runs eligibility preview without mutating `Document`.
2. **Approve / Reject (`POST /documents/purge-requests/:reqId/approve|reject`)**: Separate authorized approver (enforced when `requiresLegalReview === true` or policy requires separation) re-evaluates all eligibility checks under locks, transitions `Document` to `DELETION_PENDING`, creates `DocumentPurgeTask`, and enqueues deterministic job on `DocumentOperationsProcessor`.
3. **Fenced Execution (`DocumentOperationsProcessor` -> `DocumentPurgeService`)**:
   - Claims `DocumentPurgeTask` with lease token + expiry.
   - Re-verifies legal holds, retention, active links, and reservations under canonical locks before deleting each version's object.
   - Checks shared `storageKey` references before `deleteObject(key)` + `objectExists(key) === false`; records per-version purge completion; retries transient/timeout errors without releasing quota.
   - Inside `withOrganizationQuotaLock`: re-checks claim token, transitions `Document` to `PURGED`, decrements `usedBytes` & `fileCount` once, and writes `PURGED` audit entry to `DocumentAccessLog`.

### Documented Global Lock Order (Deadlock-Free)
1. `DocumentStorageUsage` (`FOR UPDATE` via `withOrganizationQuotaLock`)
2. Legal-hold scope advisory locks (`pg_advisory_xact_lock('doc_legal_hold', ...)` in order `ORGANIZATION` -> `CUSTOMER` -> `PATIENT` -> `INVOICE` -> `DOCUMENT`)
3. `DocumentPurgeRequest` / `DocumentPurgeTask` (`FOR UPDATE`)
4. `Document` (`FOR UPDATE`) -> `DocumentVersion` (`FOR UPDATE`) -> `DocumentStorageReservation`

---

## 9. Blockers Before Implementation (Phase 6.4.5.2.6+)

1. **Qualified Indian Compliance Sign-off**: Approved statutory minimum retention durations and anchor rules for clinical/minor records, GST invoices, accounting vouchers, and procurement documents.
2. **Schema Design Approval**: Approval for additive `PURGED` status, `DocumentPurgeRequest` / `DocumentPurgeTask` (with per-version deletion state), and `ReconciliationQuotaService` alignment.
3. **OCI Object Storage Acceptance** (if S3/OCI is target production storage): Live verification of `PutObject`, `HeadObject`, `GetObject`, `DeleteObject`, and timeout classification against OCI S3-compatible endpoint.

---

*Audit completed strictly read-only. No application code, Prisma schema, migrations, databases, or physical objects were modified.*
