-- CreateEnum
CREATE TYPE "CustomerCategory" AS ENUM ('REGULAR', 'WALK_IN', 'CORPORATE', 'FAMILY', 'VIP');

-- CreateEnum
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'MERGED');

-- CreateEnum
CREATE TYPE "CustomerGender" AS ENUM ('MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY');

-- CreateEnum
CREATE TYPE "CustomerAddressType" AS ENUM ('HOME', 'OFFICE', 'OTHER');

-- CreateEnum
CREATE TYPE "CustomerContactType" AS ENUM ('PHONE', 'EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "CustomerImportStatus" AS ENUM ('PREVIEW', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');

-- CreateTable
CREATE TABLE "customer_number_sequences" (
    "organization_id" UUID NOT NULL,
    "prefix" VARCHAR(16) NOT NULL DEFAULT 'CUS',
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 6,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_number_sequences_pkey" PRIMARY KEY ("organization_id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_number" VARCHAR(40) NOT NULL,
    "first_name" VARCHAR(120) NOT NULL,
    "last_name" VARCHAR(120),
    "display_name" VARCHAR(240) NOT NULL,
    "primary_phone" VARCHAR(30),
    "normalized_phone" VARCHAR(30),
    "secondary_phone" VARCHAR(30),
    "normalized_secondary_phone" VARCHAR(30),
    "email" VARCHAR(320),
    "normalized_email" VARCHAR(320),
    "alternative_email" VARCHAR(320),
    "normalized_alternative_email" VARCHAR(320),
    "date_of_birth" DATE,
    "gender" "CustomerGender",
    "category" "CustomerCategory" NOT NULL DEFAULT 'REGULAR',
    "custom_category_label" VARCHAR(80),
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "source" VARCHAR(80),
    "created_branch_id" UUID,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "deactivated_at" TIMESTAMPTZ(6),
    "deactivated_by_id" UUID,
    "merged_into_customer_id" UUID,
    "merged_at" TIMESTAMPTZ(6),
    "merged_by_id" UUID,
    "last_interaction_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_contacts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "contact_type" "CustomerContactType" NOT NULL,
    "label" VARCHAR(60),
    "value" VARCHAR(320) NOT NULL,
    "normalized_value" VARCHAR(320) NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_addresses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "address_type" "CustomerAddressType" NOT NULL DEFAULT 'HOME',
    "address_line1" VARCHAR(255) NOT NULL,
    "address_line2" VARCHAR(255),
    "city" VARCHAR(100) NOT NULL,
    "district" VARCHAR(100),
    "state" VARCHAR(100),
    "postal_code" VARCHAR(20),
    "country" VARCHAR(80) NOT NULL DEFAULT 'India',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_tags" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "slug" VARCHAR(80) NOT NULL,
    "color" VARCHAR(20),
    "description" VARCHAR(255),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_tag_assignments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "branch_id" UUID,
    "assigned_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_tag_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_notes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "branch_id" UUID,
    "author_user_id" UUID,
    "content" TEXT NOT NULL,
    "is_internal" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_interactions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "branch_id" UUID,
    "actor_user_id" UUID,
    "event_type" VARCHAR(80) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "summary" VARCHAR(1000),
    "reference_type" VARCHAR(80),
    "reference_id" VARCHAR(120),
    "metadata" JSONB,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_interactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_consents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "sms_transactional" BOOLEAN NOT NULL DEFAULT true,
    "email_transactional" BOOLEAN NOT NULL DEFAULT true,
    "whatsapp_transactional" BOOLEAN NOT NULL DEFAULT true,
    "sms_marketing" BOOLEAN NOT NULL DEFAULT false,
    "email_marketing" BOOLEAN NOT NULL DEFAULT false,
    "whatsapp_marketing" BOOLEAN NOT NULL DEFAULT false,
    "marketing_consent_status" VARCHAR(40) NOT NULL DEFAULT 'NOT_GIVEN',
    "consent_timestamp" TIMESTAMPTZ(6),
    "consent_source" VARCHAR(100),
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_consent_history" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "branch_id" UUID,
    "actor_user_id" UUID,
    "previous_state" JSONB NOT NULL,
    "new_state" JSONB NOT NULL,
    "consent_source" VARCHAR(100),
    "reason" VARCHAR(255),
    "changed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_consent_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_import_jobs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "created_by_id" UUID,
    "file_name" VARCHAR(255) NOT NULL,
    "status" "CustomerImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "valid_rows" INTEGER NOT NULL DEFAULT 0,
    "duplicate_rows" INTEGER NOT NULL DEFAULT 0,
    "error_rows" INTEGER NOT NULL DEFAULT 0,
    "imported_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "column_mapping" JSONB,
    "summary" JSONB,
    "error_report" JSONB,
    "preview_rows" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customers_organization_id_status_created_at_idx" ON "customers"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "customers_organization_id_normalized_phone_idx" ON "customers"("organization_id", "normalized_phone");

-- CreateIndex
CREATE INDEX "customers_organization_id_normalized_secondary_phone_idx" ON "customers"("organization_id", "normalized_secondary_phone");

-- CreateIndex
CREATE INDEX "customers_organization_id_normalized_email_idx" ON "customers"("organization_id", "normalized_email");

-- CreateIndex
CREATE INDEX "customers_organization_id_normalized_alternative_email_idx" ON "customers"("organization_id", "normalized_alternative_email");

-- CreateIndex
CREATE INDEX "customers_organization_id_category_status_idx" ON "customers"("organization_id", "category", "status");

-- CreateIndex
CREATE INDEX "customers_organization_id_display_name_idx" ON "customers"("organization_id", "display_name");

-- CreateIndex
CREATE INDEX "customers_organization_id_last_interaction_at_idx" ON "customers"("organization_id", "last_interaction_at");

-- CreateIndex
CREATE UNIQUE INDEX "customers_organization_id_customer_number_key" ON "customers"("organization_id", "customer_number");

-- CreateIndex
CREATE INDEX "customer_contacts_organization_id_customer_id_idx" ON "customer_contacts"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "customer_contacts_organization_id_normalized_value_idx" ON "customer_contacts"("organization_id", "normalized_value");

-- CreateIndex
CREATE INDEX "customer_addresses_organization_id_customer_id_idx" ON "customer_addresses"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "customer_tags_organization_id_name_idx" ON "customer_tags"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "customer_tags_organization_id_slug_key" ON "customer_tags"("organization_id", "slug");

-- CreateIndex
CREATE INDEX "customer_tag_assignments_organization_id_tag_id_idx" ON "customer_tag_assignments"("organization_id", "tag_id");

-- CreateIndex
CREATE INDEX "customer_tag_assignments_organization_id_customer_id_idx" ON "customer_tag_assignments"("organization_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_tag_assignments_customer_id_tag_id_key" ON "customer_tag_assignments"("customer_id", "tag_id");

-- CreateIndex
CREATE INDEX "customer_notes_organization_id_customer_id_created_at_idx" ON "customer_notes"("organization_id", "customer_id", "created_at");

-- CreateIndex
CREATE INDEX "customer_notes_organization_id_branch_id_created_at_idx" ON "customer_notes"("organization_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "customer_interactions_organization_id_customer_id_occurred__idx" ON "customer_interactions"("organization_id", "customer_id", "occurred_at");

-- CreateIndex
CREATE INDEX "customer_interactions_organization_id_branch_id_occurred_at_idx" ON "customer_interactions"("organization_id", "branch_id", "occurred_at");

-- CreateIndex
CREATE INDEX "customer_interactions_organization_id_event_type_occurred_a_idx" ON "customer_interactions"("organization_id", "event_type", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "customer_consents_customer_id_key" ON "customer_consents"("customer_id");

-- CreateIndex
CREATE INDEX "customer_consents_organization_id_marketing_consent_status_idx" ON "customer_consents"("organization_id", "marketing_consent_status");

-- CreateIndex
CREATE INDEX "customer_consent_history_organization_id_customer_id_change_idx" ON "customer_consent_history"("organization_id", "customer_id", "changed_at");

-- CreateIndex
CREATE INDEX "customer_import_jobs_organization_id_created_at_idx" ON "customer_import_jobs"("organization_id", "created_at");

-- AddForeignKey
ALTER TABLE "customer_number_sequences" ADD CONSTRAINT "customer_number_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_branch_id_fkey" FOREIGN KEY ("created_branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_merged_into_customer_id_fkey" FOREIGN KEY ("merged_into_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_addresses" ADD CONSTRAINT "customer_addresses_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tags" ADD CONSTRAINT "customer_tags_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tag_assignments" ADD CONSTRAINT "customer_tag_assignments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tag_assignments" ADD CONSTRAINT "customer_tag_assignments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tag_assignments" ADD CONSTRAINT "customer_tag_assignments_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "customer_tags"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_notes" ADD CONSTRAINT "customer_notes_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_interactions" ADD CONSTRAINT "customer_interactions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_interactions" ADD CONSTRAINT "customer_interactions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_interactions" ADD CONSTRAINT "customer_interactions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_interactions" ADD CONSTRAINT "customer_interactions_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_consents" ADD CONSTRAINT "customer_consents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_consents" ADD CONSTRAINT "customer_consents_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_consent_history" ADD CONSTRAINT "customer_consent_history_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_consent_history" ADD CONSTRAINT "customer_consent_history_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_consent_history" ADD CONSTRAINT "customer_consent_history_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_consent_history" ADD CONSTRAINT "customer_consent_history_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_import_jobs" ADD CONSTRAINT "customer_import_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_import_jobs" ADD CONSTRAINT "customer_import_jobs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_import_jobs" ADD CONSTRAINT "customer_import_jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill customers module activation for existing organizations (idempotent)
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT
  gen_random_uuid(),
  o."id",
  'customers',
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "organizations" o
WHERE o."deleted_at" IS NULL
ON CONFLICT ("organization_id", "module_key") DO NOTHING;

-- Backfill granular customer permissions for existing system OWNER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT
  gen_random_uuid(),
  r."id",
  p."permission_key",
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('customers.create'),
    ('customers.update'),
    ('customers.deactivate'),
    ('customers.import'),
    ('customers.add_notes'),
    ('customers.manage_tags'),
    ('customers.manage_consents'),
    ('customers.merge')
) AS p("permission_key")
WHERE r."is_system" = true AND r."code" = 'OWNER'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

-- Backfill operational customer permissions for existing system MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT
  gen_random_uuid(),
  r."id",
  p."permission_key",
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('customers.create'),
    ('customers.update'),
    ('customers.deactivate'),
    ('customers.import'),
    ('customers.export'),
    ('customers.add_notes'),
    ('customers.manage_tags'),
    ('customers.manage_consents')
) AS p("permission_key")
WHERE r."is_system" = true AND r."code" = 'MANAGER'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

