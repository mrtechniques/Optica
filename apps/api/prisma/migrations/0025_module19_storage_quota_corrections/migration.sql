-- Module 19 Phase 6.4.1: Additive StorageQuotaCorrection ledger for idempotency & before/after snapshots

CREATE TABLE IF NOT EXISTS "storage_quota_corrections" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "preview_report_id" UUID NOT NULL,
  "idempotency_key" VARCHAR(120) NOT NULL,
  "status" VARCHAR(30) NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "initiated_by_platform_admin_id" UUID,
  "before_values" JSONB NOT NULL,
  "expected_values" JSONB NOT NULL,
  "after_values" JSONB NOT NULL,
  "deltas" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(6),
  CONSTRAINT "storage_quota_corrections_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "storage_quota_corrections_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "storage_quota_corrections_preview_report_id_fkey"
    FOREIGN KEY ("preview_report_id") REFERENCES "storage_reconciliation_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "storage_quota_corrections_organization_id_idempotency_key_key"
  ON "storage_quota_corrections"("organization_id", "idempotency_key");

CREATE INDEX IF NOT EXISTS "storage_quota_corrections_organization_id_created_at_idx"
  ON "storage_quota_corrections"("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "storage_quota_corrections_preview_report_id_idx"
  ON "storage_quota_corrections"("preview_report_id");
