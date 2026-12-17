-- Phase 6.4.5.2.7: Permanent Document Purge Tasks, Tombstone Markers & Audit Immutability

ALTER TYPE "DocumentStatus" ADD VALUE IF NOT EXISTS 'PURGED';

CREATE TYPE "DocumentPurgeTaskStatus" AS ENUM (
  'PENDING',
  'CLAIMED',
  'IN_PROGRESS',
  'PARTIALLY_COMPLETED',
  'FAILED_RETRYABLE',
  'UNCERTAIN_STORAGE',
  'COMPLETED',
  'CANCELLED',
  'BLOCKED'
);

CREATE TYPE "DocumentPurgeVersionOutcome" AS ENUM (
  'PENDING',
  'DELETED',
  'ALREADY_MISSING',
  'SKIPPED_SHARED_REFERENCE',
  'FAILED_RETRYABLE',
  'UNCERTAIN_OUTCOME'
);

ALTER TABLE "documents"
  ADD COLUMN IF NOT EXISTS "purged_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "purged_by_task_id" UUID,
  ADD COLUMN IF NOT EXISTS "purge_receipt_summary" JSONB;

ALTER TABLE "document_versions"
  ADD COLUMN IF NOT EXISTS "purged_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "purge_outcome" VARCHAR(40),
  ADD COLUMN IF NOT EXISTS "purge_task_id" UUID;

CREATE TABLE "document_purge_tasks" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "purge_request_id" UUID NOT NULL,
  "status" "DocumentPurgeTaskStatus" NOT NULL DEFAULT 'PENDING',
  "grace_period_ends_at" TIMESTAMPTZ(6) NOT NULL,
  "claim_token" VARCHAR(120),
  "claimed_by_worker" VARCHAR(120),
  "claimed_at" TIMESTAMPTZ(6),
  "lease_expires_at" TIMESTAMPTZ(6),
  "attempt_count" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "next_retry_at" TIMESTAMPTZ(6),
  "last_error_code" VARCHAR(80),
  "last_error_message" VARCHAR(500),
  "blocked_reason" VARCHAR(500),
  "quota_released" BOOLEAN NOT NULL DEFAULT false,
  "quota_released_bytes" BIGINT NOT NULL DEFAULT 0,
  "quota_released_archived_bytes" BIGINT NOT NULL DEFAULT 0,
  "quota_released_file_count" INTEGER NOT NULL DEFAULT 0,
  "quota_released_at" TIMESTAMPTZ(6),
  "total_versions" INTEGER NOT NULL DEFAULT 0,
  "completed_versions" INTEGER NOT NULL DEFAULT 0,
  "completed_at" TIMESTAMPTZ(6),
  "cancelled_at" TIMESTAMPTZ(6),
  "bullmq_job_id" VARCHAR(120),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "document_purge_tasks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "document_purge_task_versions" (
  "id" UUID NOT NULL,
  "purge_task_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "document_version_id" UUID NOT NULL,
  "version_number" INTEGER NOT NULL,
  "storage_provider" VARCHAR(40) NOT NULL,
  "storage_key" VARCHAR(500) NOT NULL,
  "file_size_bytes" BIGINT NOT NULL,
  "attempt_key" VARCHAR(120) NOT NULL,
  "outcome" "DocumentPurgeVersionOutcome" NOT NULL DEFAULT 'PENDING',
  "provider_verified_absent" BOOLEAN NOT NULL DEFAULT false,
  "shared_reference_detected" BOOLEAN NOT NULL DEFAULT false,
  "last_attempt_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "error_message" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "document_purge_task_versions_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "document_purge_tasks_purge_request_id_key"
  ON "document_purge_tasks"("purge_request_id");

CREATE UNIQUE INDEX "document_purge_tasks_active_doc_key"
  ON "document_purge_tasks"("organization_id", "document_id")
  WHERE "status" IN (
    'PENDING',
    'CLAIMED',
    'IN_PROGRESS',
    'PARTIALLY_COMPLETED',
    'FAILED_RETRYABLE',
    'UNCERTAIN_STORAGE'
  );

CREATE INDEX "document_purge_tasks_organization_id_status_grace_period_ends_at_idx"
  ON "document_purge_tasks"("organization_id", "status", "grace_period_ends_at");

CREATE INDEX "document_purge_tasks_status_lease_expires_at_idx"
  ON "document_purge_tasks"("status", "lease_expires_at");

CREATE INDEX "document_purge_tasks_status_next_retry_at_idx"
  ON "document_purge_tasks"("status", "next_retry_at");

CREATE UNIQUE INDEX "document_purge_task_versions_purge_task_id_document_version_id_key"
  ON "document_purge_task_versions"("purge_task_id", "document_version_id");

CREATE INDEX "document_purge_task_versions_organization_id_storage_key_idx"
  ON "document_purge_task_versions"("organization_id", "storage_key");

CREATE INDEX "document_purge_task_versions_purge_task_id_outcome_idx"
  ON "document_purge_task_versions"("purge_task_id", "outcome");

ALTER TABLE "document_purge_tasks"
  ADD CONSTRAINT "document_purge_tasks_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "document_purge_tasks"
  ADD CONSTRAINT "document_purge_tasks_document_id_fkey"
  FOREIGN KEY ("document_id") REFERENCES "documents"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "document_purge_tasks"
  ADD CONSTRAINT "document_purge_tasks_purge_request_id_fkey"
  FOREIGN KEY ("purge_request_id") REFERENCES "document_purge_requests"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "document_purge_task_versions"
  ADD CONSTRAINT "document_purge_task_versions_purge_task_id_fkey"
  FOREIGN KEY ("purge_task_id") REFERENCES "document_purge_tasks"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Database-level immutability enforcement for document_access_logs (matching legal_hold_events)
CREATE OR REPLACE FUNCTION prevent_document_access_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'document_access_logs is append-only and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_document_access_logs_immutable
  BEFORE UPDATE OR DELETE ON "document_access_logs"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_document_access_log_mutation();
