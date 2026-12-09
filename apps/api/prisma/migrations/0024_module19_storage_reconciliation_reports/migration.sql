-- Module 19 Phase 6.3: Additive Storage Reconciliation Report & Issue persistence

DO $$ BEGIN
  CREATE TYPE "StorageReconciliationStatus" AS ENUM ('RUNNING', 'COMPLETED', 'PARTIAL', 'FAILED', 'CANCELLED');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "StorageReconciliationIssueCategory" AS ENUM (
    'ORPHANED_OBJECT',
    'MISSING_OBJECT',
    'CHECKSUM_MISMATCH',
    'DUPLICATE_REFERENCE',
    'METADATA_MISMATCH',
    'UNVERIFIED_OBJECT'
  );
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "StorageReconciliationSeverity" AS ENUM ('INFO', 'WARNING', 'HIGH', 'CRITICAL');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "storage_reconciliation_reports" (
  "id" UUID NOT NULL,
  "organization_id" UUID,
  "provider" VARCHAR(40) NOT NULL,
  "status" "StorageReconciliationStatus" NOT NULL DEFAULT 'RUNNING',
  "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "completed_at" TIMESTAMPTZ(6),
  "duration_ms" INTEGER,
  "scanned_object_count" INTEGER NOT NULL DEFAULT 0,
  "scanned_document_count" INTEGER NOT NULL DEFAULT 0,
  "scanned_version_count" INTEGER NOT NULL DEFAULT 0,
  "orphaned_object_count" INTEGER NOT NULL DEFAULT 0,
  "missing_object_count" INTEGER NOT NULL DEFAULT 0,
  "checksum_mismatch_count" INTEGER NOT NULL DEFAULT 0,
  "duplicate_reference_count" INTEGER NOT NULL DEFAULT 0,
  "metadata_mismatch_count" INTEGER NOT NULL DEFAULT 0,
  "unverified_count" INTEGER NOT NULL DEFAULT 0,
  "error_count" INTEGER NOT NULL DEFAULT 0,
  "dry_run" BOOLEAN NOT NULL DEFAULT true,
  "initiated_by" VARCHAR(80),
  "summary" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "storage_reconciliation_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "storage_reconciliation_reports_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "storage_reconciliation_reports_organization_id_created_at_idx"
  ON "storage_reconciliation_reports"("organization_id", "created_at");

CREATE INDEX IF NOT EXISTS "storage_reconciliation_reports_status_created_at_idx"
  ON "storage_reconciliation_reports"("status", "created_at");

CREATE TABLE IF NOT EXISTS "storage_reconciliation_issues" (
  "id" UUID NOT NULL,
  "report_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "category" "StorageReconciliationIssueCategory" NOT NULL,
  "severity" "StorageReconciliationSeverity" NOT NULL DEFAULT 'WARNING',
  "document_id" UUID,
  "version_number" INTEGER,
  "object_key_hash" VARCHAR(64),
  "expected_size_bytes" BIGINT,
  "actual_size_bytes" BIGINT,
  "expected_checksum" VARCHAR(64),
  "actual_checksum" VARCHAR(64),
  "remediation_eligible" BOOLEAN NOT NULL DEFAULT false,
  "details" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "storage_reconciliation_issues_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "storage_reconciliation_issues_report_id_fkey"
    FOREIGN KEY ("report_id") REFERENCES "storage_reconciliation_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "storage_reconciliation_issues_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "storage_reconciliation_issues_report_id_category_severity_idx"
  ON "storage_reconciliation_issues"("report_id", "category", "severity");

CREATE INDEX IF NOT EXISTS "storage_reconciliation_issues_organization_id_created_at_idx"
  ON "storage_reconciliation_issues"("organization_id", "created_at");
