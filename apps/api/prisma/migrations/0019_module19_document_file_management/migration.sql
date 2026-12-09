-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('UPLOADING', 'PENDING_SCAN', 'SCAN_NOT_CONFIGURED', 'AVAILABLE', 'QUARANTINED', 'FAILED', 'ARCHIVED', 'DELETION_PENDING', 'DELETED');

-- CreateEnum
CREATE TYPE "DocumentScanStatus" AS ENUM ('PENDING', 'CLEAN', 'INFECTED', 'FAILED', 'SCAN_NOT_CONFIGURED');

-- CreateEnum
CREATE TYPE "DocumentIntegrityStatus" AS ENUM ('PENDING', 'VERIFIED', 'MISMATCH', 'UNVERIFIED');

-- CreateEnum
CREATE TYPE "DocumentVisibility" AS ENUM ('PRIVATE', 'BRANCH', 'ORGANIZATION', 'CLINICAL_RESTRICTED', 'PORTAL_SHARED');

-- CreateEnum
CREATE TYPE "DocumentUploadSessionStatus" AS ENUM ('RESERVED', 'UPLOADING', 'COMPLETED', 'FAILED', 'EXPIRED', 'CANCELLED');

-- AlterTable
ALTER TABLE "clinical_documents" ADD COLUMN     "document_id" UUID;

-- AlterTable
ALTER TABLE "supplier_documents" ADD COLUMN     "document_id" UUID;

-- CreateTable
CREATE TABLE "document_category_configs" (
    "id" UUID NOT NULL,
    "organization_id" UUID,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "scope" VARCHAR(60) NOT NULL,
    "description" VARCHAR(300),
    "default_retention_days" INTEGER,
    "is_clinical_protected" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_category_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_retention_policies" (
    "id" UUID NOT NULL,
    "organization_id" UUID,
    "policy_code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category_code" VARCHAR(80),
    "retention_days" INTEGER NOT NULL,
    "minimum_retention_days" INTEGER,
    "auto_archive_after_days" INTEGER,
    "allow_auto_delete" BOOLEAN NOT NULL DEFAULT false,
    "requires_legal_review" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_retention_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "document_number" VARCHAR(80) NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "description" VARCHAR(1000),
    "category_config_id" UUID,
    "category_code" VARCHAR(80) NOT NULL,
    "document_type" VARCHAR(80) NOT NULL,
    "mime_type" VARCHAR(160) NOT NULL,
    "original_file_name" VARCHAR(255) NOT NULL,
    "stored_file_name" VARCHAR(255) NOT NULL,
    "storage_provider" VARCHAR(40) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "checksum_sha256" VARCHAR(64) NOT NULL,
    "encryption_status" VARCHAR(40) NOT NULL DEFAULT 'SERVER_SIDE',
    "scan_status" "DocumentScanStatus" NOT NULL DEFAULT 'PENDING',
    "scan_result_message" VARCHAR(500),
    "scanned_at" TIMESTAMPTZ(6),
    "integrity_status" "DocumentIntegrityStatus" NOT NULL DEFAULT 'PENDING',
    "integrity_verified_at" TIMESTAMPTZ(6),
    "upload_completed_at" TIMESTAMPTZ(6),
    "status" "DocumentStatus" NOT NULL DEFAULT 'UPLOADING',
    "visibility" "DocumentVisibility" NOT NULL DEFAULT 'ORGANIZATION',
    "current_version_number" INTEGER NOT NULL DEFAULT 1,
    "uploaded_by_id" UUID,
    "retention_policy_id" UUID,
    "retention_until" TIMESTAMPTZ(6),
    "legal_hold" BOOLEAN NOT NULL DEFAULT false,
    "legal_hold_reason" VARCHAR(500),
    "legal_hold_set_by_id" UUID,
    "legal_hold_set_at" TIMESTAMPTZ(6),
    "archived_at" TIMESTAMPTZ(6),
    "deletion_authorized_by_id" UUID,
    "deletion_authorized_at" TIMESTAMPTZ(6),
    "deletion_reason" VARCHAR(500),
    "deleted_by_id" UUID,
    "deleted_at" TIMESTAMPTZ(6),
    "customer_id" UUID,
    "patient_id" UUID,
    "prescription_id" UUID,
    "encounter_id" UUID,
    "appointment_id" UUID,
    "spectacle_order_id" UUID,
    "sales_invoice_id" UUID,
    "supplier_id" UUID,
    "purchase_order_id" UUID,
    "grn_id" UUID,
    "optical_calculation_id" UUID,
    "support_ticket_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_versions" (
    "id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "storage_provider" VARCHAR(40) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "original_file_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(160) NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "checksum_sha256" VARCHAR(64) NOT NULL,
    "uploaded_by_id" UUID,
    "change_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_shares" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "shared_with_customer_id" UUID,
    "shared_with_patient_id" UUID,
    "allow_portal_download" BOOLEAN NOT NULL DEFAULT true,
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_shares_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_access_logs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "version_number" INTEGER,
    "actor_type" VARCHAR(40) NOT NULL,
    "actor_id" UUID,
    "action" VARCHAR(60) NOT NULL,
    "reason" VARCHAR(500),
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(300),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_access_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_upload_sessions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "document_id" UUID,
    "storage_provider" VARCHAR(40) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "expected_mime_type" VARCHAR(160) NOT NULL,
    "reserved_bytes" BIGINT NOT NULL,
    "expected_sha256" VARCHAR(64),
    "status" "DocumentUploadSessionStatus" NOT NULL DEFAULT 'RESERVED',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "document_upload_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_storage_usages" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "used_bytes" BIGINT NOT NULL DEFAULT 0,
    "reserved_bytes" BIGINT NOT NULL DEFAULT 0,
    "archived_bytes" BIGINT NOT NULL DEFAULT 0,
    "file_count" INTEGER NOT NULL DEFAULT 0,
    "last_reconciled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_storage_usages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "document_category_configs_is_active_scope_idx" ON "document_category_configs"("is_active", "scope");

-- CreateIndex
CREATE UNIQUE INDEX "document_category_configs_organization_id_code_key" ON "document_category_configs"("organization_id", "code");

-- CreateIndex
CREATE INDEX "document_retention_policies_is_active_category_code_idx" ON "document_retention_policies"("is_active", "category_code");

-- CreateIndex
CREATE UNIQUE INDEX "document_retention_policies_organization_id_policy_code_key" ON "document_retention_policies"("organization_id", "policy_code");

-- CreateIndex
CREATE INDEX "documents_organization_id_status_created_at_idx" ON "documents"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "documents_organization_id_branch_id_status_idx" ON "documents"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "documents_organization_id_category_code_status_idx" ON "documents"("organization_id", "category_code", "status");

-- CreateIndex
CREATE INDEX "documents_organization_id_patient_id_idx" ON "documents"("organization_id", "patient_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_customer_id_idx" ON "documents"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_spectacle_order_id_idx" ON "documents"("organization_id", "spectacle_order_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_supplier_id_idx" ON "documents"("organization_id", "supplier_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_sales_invoice_id_idx" ON "documents"("organization_id", "sales_invoice_id");

-- CreateIndex
CREATE INDEX "documents_organization_id_legal_hold_retention_until_idx" ON "documents"("organization_id", "legal_hold", "retention_until");

-- CreateIndex
CREATE UNIQUE INDEX "documents_organization_id_document_number_key" ON "documents"("organization_id", "document_number");

-- CreateIndex
CREATE INDEX "document_versions_document_id_created_at_idx" ON "document_versions"("document_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "document_versions_document_id_version_number_key" ON "document_versions"("document_id", "version_number");

-- CreateIndex
CREATE INDEX "document_shares_organization_id_document_id_idx" ON "document_shares"("organization_id", "document_id");

-- CreateIndex
CREATE INDEX "document_shares_organization_id_shared_with_customer_id_idx" ON "document_shares"("organization_id", "shared_with_customer_id");

-- CreateIndex
CREATE INDEX "document_shares_organization_id_shared_with_patient_id_idx" ON "document_shares"("organization_id", "shared_with_patient_id");

-- CreateIndex
CREATE INDEX "document_access_logs_organization_id_document_id_created_at_idx" ON "document_access_logs"("organization_id", "document_id", "created_at");

-- CreateIndex
CREATE INDEX "document_access_logs_organization_id_actor_id_created_at_idx" ON "document_access_logs"("organization_id", "actor_id", "created_at");

-- CreateIndex
CREATE INDEX "document_upload_sessions_organization_id_status_expires_at_idx" ON "document_upload_sessions"("organization_id", "status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "document_storage_usages_organization_id_key" ON "document_storage_usages"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinical_documents_document_id_key" ON "clinical_documents"("document_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_documents_document_id_key" ON "supplier_documents"("document_id");

-- AddForeignKey
ALTER TABLE "supplier_documents" ADD CONSTRAINT "supplier_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_category_configs" ADD CONSTRAINT "document_category_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_retention_policies" ADD CONSTRAINT "document_retention_policies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_category_config_id_fkey" FOREIGN KEY ("category_config_id") REFERENCES "document_category_configs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_retention_policy_id_fkey" FOREIGN KEY ("retention_policy_id") REFERENCES "document_retention_policies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_legal_hold_set_by_id_fkey" FOREIGN KEY ("legal_hold_set_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_deletion_authorized_by_id_fkey" FOREIGN KEY ("deletion_authorized_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "clinical_encounters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_spectacle_order_id_fkey" FOREIGN KEY ("spectacle_order_id") REFERENCES "spectacle_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_sales_invoice_id_fkey" FOREIGN KEY ("sales_invoice_id") REFERENCES "sales_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "goods_received_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_optical_calculation_id_fkey" FOREIGN KEY ("optical_calculation_id") REFERENCES "optical_calculation_records"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documents" ADD CONSTRAINT "documents_support_ticket_id_fkey" FOREIGN KEY ("support_ticket_id") REFERENCES "customer_portal_support_tickets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_shared_with_customer_id_fkey" FOREIGN KEY ("shared_with_customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_shared_with_patient_id_fkey" FOREIGN KEY ("shared_with_patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_shares" ADD CONSTRAINT "document_shares_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_access_logs" ADD CONSTRAINT "document_access_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_access_logs" ADD CONSTRAINT "document_access_logs_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_upload_sessions" ADD CONSTRAINT "document_upload_sessions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_upload_sessions" ADD CONSTRAINT "document_upload_sessions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_upload_sessions" ADD CONSTRAINT "document_upload_sessions_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_upload_sessions" ADD CONSTRAINT "document_upload_sessions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_storage_usages" ADD CONSTRAINT "document_storage_usages_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Database-level non-negative & version safeguards
ALTER TABLE "documents" ADD CONSTRAINT "documents_file_size_non_negative" CHECK ("file_size_bytes" >= 0);
ALTER TABLE "documents" ADD CONSTRAINT "documents_current_version_positive" CHECK ("current_version_number" >= 1);
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_file_size_non_negative" CHECK ("file_size_bytes" >= 0);
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_version_positive" CHECK ("version_number" >= 1);
ALTER TABLE "document_upload_sessions" ADD CONSTRAINT "document_upload_sessions_reserved_non_negative" CHECK ("reserved_bytes" >= 0);
ALTER TABLE "document_storage_usages" ADD CONSTRAINT "document_storage_usages_used_non_negative" CHECK ("used_bytes" >= 0);
ALTER TABLE "document_storage_usages" ADD CONSTRAINT "document_storage_usages_reserved_non_negative" CHECK ("reserved_bytes" >= 0);
ALTER TABLE "document_storage_usages" ADD CONSTRAINT "document_storage_usages_archived_non_negative" CHECK ("archived_bytes" >= 0);
ALTER TABLE "document_storage_usages" ADD CONSTRAINT "document_storage_usages_file_count_non_negative" CHECK ("file_count" >= 0);