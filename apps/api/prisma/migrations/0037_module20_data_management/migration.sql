-- Module 20: Data Import, Export & Migration System

CREATE TYPE "DataJobStatus" AS ENUM (
  'PENDING',
  'UPLOADED',
  'VALIDATING',
  'VALIDATED',
  'PROCESSING',
  'COMPLETED',
  'COMPLETED_WITH_ERRORS',
  'FAILED',
  'CANCELLED',
  'EXPIRED'
);

CREATE TYPE "DataImportEntityType" AS ENUM (
  'CUSTOMERS',
  'PRODUCTS',
  'INVENTORY_OPENING',
  'HISTORICAL_MIGRATION'
);

CREATE TYPE "DataImportDuplicatePolicy" AS ENUM (
  'SKIP',
  'UPDATE_PERMITTED',
  'CREATE_NEW'
);

CREATE TYPE "DataImportFormat" AS ENUM (
  'XLSX',
  'JSON'
);

CREATE TYPE "DataExportCategory" AS ENUM (
  'CUSTOMERS',
  'PRODUCTS_INVENTORY',
  'SUPPLIERS',
  'SALES',
  'PROCUREMENT',
  'ACCOUNTING',
  'CLINIC',
  'SPECTACLE_ORDERS',
  'REPORTS_ANALYTICS',
  'LOYALTY',
  'DOCUMENTS_METADATA'
);

CREATE TYPE "DataExportFormat" AS ENUM (
  'PDF',
  'XLSX',
  'JSON',
  'CSV'
);

CREATE TABLE "data_import_jobs" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "branch_id" UUID,
  "requested_by_user_id" UUID NOT NULL,
  "confirmed_by_user_id" UUID,
  "entity_type" "DataImportEntityType" NOT NULL,
  "format" "DataImportFormat",
  "status" "DataJobStatus" NOT NULL DEFAULT 'PENDING',
  "duplicate_policy" "DataImportDuplicatePolicy" NOT NULL DEFAULT 'SKIP',
  "source_file_name" VARCHAR(255),
  "source_mime_type" VARCHAR(160),
  "source_size_bytes" BIGINT,
  "source_checksum_sha256" VARCHAR(64),
  "source_storage_key" VARCHAR(500),
  "column_mapping" JSONB,
  "validation_summary" JSONB,
  "error_report_storage_key" VARCHAR(500),
  "total_rows" INTEGER NOT NULL DEFAULT 0,
  "valid_rows" INTEGER NOT NULL DEFAULT 0,
  "warning_rows" INTEGER NOT NULL DEFAULT 0,
  "duplicate_rows" INTEGER NOT NULL DEFAULT 0,
  "rejected_rows" INTEGER NOT NULL DEFAULT 0,
  "processed_rows" INTEGER NOT NULL DEFAULT 0,
  "created_count" INTEGER NOT NULL DEFAULT 0,
  "updated_count" INTEGER NOT NULL DEFAULT 0,
  "skipped_count" INTEGER NOT NULL DEFAULT 0,
  "failed_count" INTEGER NOT NULL DEFAULT 0,
  "idempotency_key" VARCHAR(120),
  "is_historical_migration" BOOLEAN NOT NULL DEFAULT false,
  "migration_scope" VARCHAR(80),
  "source_system_name" VARCHAR(120),
  "bullmq_job_id" VARCHAR(120),
  "started_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "expires_at" TIMESTAMPTZ(6),
  "failure_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "data_import_jobs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "data_import_mapping_profiles" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "entity_type" "DataImportEntityType" NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "column_mapping" JSONB NOT NULL,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "data_import_mapping_profiles_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "data_import_rows" (
  "id" UUID NOT NULL,
  "job_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "row_number" INTEGER NOT NULL,
  "action" VARCHAR(20) NOT NULL,
  "status" VARCHAR(20) NOT NULL,
  "natural_key" VARCHAR(200),
  "normalized_data" JSONB NOT NULL,
  "target_entity_id" UUID,
  "error_message" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "data_import_rows_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "data_import_errors" (
  "id" UUID NOT NULL,
  "job_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "row_number" INTEGER NOT NULL,
  "severity" VARCHAR(20) NOT NULL,
  "field" VARCHAR(80),
  "code" VARCHAR(80) NOT NULL,
  "message" VARCHAR(500) NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "data_import_errors_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "data_export_jobs" (
  "id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "branch_id" UUID,
  "requested_by_user_id" UUID NOT NULL,
  "category" "DataExportCategory" NOT NULL,
  "format" "DataExportFormat" NOT NULL,
  "status" "DataJobStatus" NOT NULL DEFAULT 'PENDING',
  "filters" JSONB,
  "selected_fields" JSONB,
  "row_count" INTEGER NOT NULL DEFAULT 0,
  "file_size_bytes" BIGINT,
  "checksum_sha256" VARCHAR(64),
  "output_file_name" VARCHAR(255),
  "output_storage_key" VARCHAR(500),
  "bullmq_job_id" VARCHAR(120),
  "started_at" TIMESTAMPTZ(6),
  "completed_at" TIMESTAMPTZ(6),
  "expires_at" TIMESTAMPTZ(6),
  "failure_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,

  CONSTRAINT "data_export_jobs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "data_import_jobs_organization_id_idempotency_key_key"
  ON "data_import_jobs"("organization_id", "idempotency_key");

CREATE INDEX "data_import_jobs_organization_id_status_created_at_idx"
  ON "data_import_jobs"("organization_id", "status", "created_at");

CREATE INDEX "data_import_jobs_organization_id_entity_type_created_at_idx"
  ON "data_import_jobs"("organization_id", "entity_type", "created_at");

CREATE UNIQUE INDEX "data_import_mapping_profiles_organization_id_entity_type_name_key"
  ON "data_import_mapping_profiles"("organization_id", "entity_type", "name");

CREATE UNIQUE INDEX "data_import_rows_job_id_row_number_key"
  ON "data_import_rows"("job_id", "row_number");

CREATE INDEX "data_import_rows_job_id_status_idx"
  ON "data_import_rows"("job_id", "status");

CREATE INDEX "data_import_rows_organization_id_job_id_idx"
  ON "data_import_rows"("organization_id", "job_id");

CREATE INDEX "data_import_errors_job_id_severity_row_number_idx"
  ON "data_import_errors"("job_id", "severity", "row_number");

CREATE INDEX "data_export_jobs_organization_id_status_created_at_idx"
  ON "data_export_jobs"("organization_id", "status", "created_at");

CREATE INDEX "data_export_jobs_organization_id_category_created_at_idx"
  ON "data_export_jobs"("organization_id", "category", "created_at");

ALTER TABLE "data_import_jobs"
  ADD CONSTRAINT "data_import_jobs_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "data_import_jobs"
  ADD CONSTRAINT "data_import_jobs_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "data_import_jobs"
  ADD CONSTRAINT "data_import_jobs_requested_by_user_id_fkey"
  FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "data_import_jobs"
  ADD CONSTRAINT "data_import_jobs_confirmed_by_user_id_fkey"
  FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "data_import_mapping_profiles"
  ADD CONSTRAINT "data_import_mapping_profiles_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "data_import_rows"
  ADD CONSTRAINT "data_import_rows_job_id_fkey"
  FOREIGN KEY ("job_id") REFERENCES "data_import_jobs"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "data_import_errors"
  ADD CONSTRAINT "data_import_errors_job_id_fkey"
  FOREIGN KEY ("job_id") REFERENCES "data_import_jobs"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "data_export_jobs"
  ADD CONSTRAINT "data_export_jobs_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "data_export_jobs"
  ADD CONSTRAINT "data_export_jobs_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "data_export_jobs"
  ADD CONSTRAINT "data_export_jobs_requested_by_user_id_fkey"
  FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
