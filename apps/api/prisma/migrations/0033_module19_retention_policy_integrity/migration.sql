-- Phase 6.4.5.2.3.2: Platform Retention Policy Uniqueness & Multi-Domain Provenance Snapshot

CREATE UNIQUE INDEX "document_retention_policies_platform_code_version_key"
  ON "document_retention_policies" ("policy_code", "version")
  WHERE "organization_id" IS NULL;

ALTER TABLE "documents"
  ADD COLUMN "retention_provenance" JSONB;
