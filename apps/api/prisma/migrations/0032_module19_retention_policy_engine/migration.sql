-- Phase 6.4.5.2.3: Retention Policy Engine, Policy Versioning & Statutory Floor Enforcement

CREATE TYPE "DocumentRetentionAnchorType" AS ENUM (
  'UPLOAD_DATE',
  'INVOICE_ISSUE_DATE',
  'TRANSACTION_COMPLETION_DATE',
  'CLINICAL_ENCOUNTER_CLOSED_DATE',
  'FINANCIAL_PERIOD_END',
  'OTHER_APPROVED_DATE'
);

CREATE TYPE "DocumentRetentionStatus" AS ENUM (
  'ASSIGNED',
  'UNASSIGNED',
  'PENDING_ANCHOR',
  'AMBIGUOUS'
);

CREATE TYPE "DocumentRetentionPolicyScope" AS ENUM (
  'PLATFORM_FLOOR',
  'ORGANIZATION'
);

CREATE TYPE "DocumentRetentionDomain" AS ENUM (
  'CLINICAL',
  'TAX_INVOICE',
  'ACCOUNTING',
  'PROCUREMENT',
  'CUSTOMER',
  'GENERAL'
);

ALTER TABLE "document_retention_policies"
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "scope" "DocumentRetentionPolicyScope" NOT NULL DEFAULT 'ORGANIZATION',
  ADD COLUMN "domain" "DocumentRetentionDomain" NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN "anchor_type" "DocumentRetentionAnchorType" NOT NULL DEFAULT 'UPLOAD_DATE',
  ADD COLUMN "effective_from" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ADD COLUMN "superseded_at" TIMESTAMPTZ(6),
  ADD COLUMN "superseded_by_policy_id" UUID,
  ADD COLUMN "created_by_id" UUID,
  ADD COLUMN "change_reason" VARCHAR(500);

DROP INDEX IF EXISTS "document_retention_policies_organization_id_policy_code_key";
CREATE UNIQUE INDEX "document_retention_policies_organization_id_policy_code_version_key"
  ON "document_retention_policies"("organization_id", "policy_code", "version");
CREATE INDEX "document_retention_policies_organization_id_policy_code_is_active_idx"
  ON "document_retention_policies"("organization_id", "policy_code", "is_active");
CREATE INDEX "document_retention_policies_scope_domain_is_active_idx"
  ON "document_retention_policies"("scope", "domain", "is_active");

ALTER TABLE "documents"
  ADD COLUMN "retention_policy_version" INTEGER,
  ADD COLUMN "retention_status" "DocumentRetentionStatus" NOT NULL DEFAULT 'UNASSIGNED',
  ADD COLUMN "retention_anchor_type" "DocumentRetentionAnchorType",
  ADD COLUMN "retention_anchor_date" TIMESTAMPTZ(6),
  ADD COLUMN "retention_baseline_at" TIMESTAMPTZ(6),
  ADD COLUMN "retention_locked_minimum_until" TIMESTAMPTZ(6),
  ADD COLUMN "retention_source" VARCHAR(60),
  ADD COLUMN "retention_resolution_note" VARCHAR(500);
