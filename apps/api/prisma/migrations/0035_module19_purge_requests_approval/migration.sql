-- Phase 6.4.5.2.6: Durable Deletion Requests, Two-Person Approval & Tombstone Foundation

CREATE TYPE "DocumentPurgeRequestStatus" AS ENUM (
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED'
);

CREATE TABLE "document_purge_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "document_id" UUID NOT NULL,
  "status" "DocumentPurgeRequestStatus" NOT NULL DEFAULT 'REQUESTED',
  "requester_user_id" UUID NOT NULL,
  "request_reason" VARCHAR(500) NOT NULL,
  "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "retention_policy_id" UUID,
  "retention_policy_version" INTEGER,
  "retention_until_snapshot" TIMESTAMPTZ(6),
  "requires_legal_review" BOOLEAN NOT NULL DEFAULT false,
  "requires_separate_approver" BOOLEAN NOT NULL DEFAULT true,
  "eligibility_summary" JSONB NOT NULL,
  "last_eligibility_checked_at" TIMESTAMPTZ(6) NOT NULL,
  "decision_by_user_id" UUID,
  "decided_at" TIMESTAMPTZ(6),
  "decision_reason" VARCHAR(500),
  "cancelled_by_user_id" UUID,
  "cancelled_at" TIMESTAMPTZ(6),
  "cancellation_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "document_purge_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_purge_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "document_purge_requests_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "document_purge_requests_requester_user_id_fkey" FOREIGN KEY ("requester_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "document_purge_requests_decision_by_user_id_fkey" FOREIGN KEY ("decision_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "document_purge_requests_cancelled_by_user_id_fkey" FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "document_purge_requests_active_doc_key"
  ON "document_purge_requests" ("organization_id", "document_id")
  WHERE "status" IN ('REQUESTED', 'APPROVED');

CREATE INDEX "document_purge_requests_organization_id_status_requested_at_idx"
  ON "document_purge_requests"("organization_id", "status", "requested_at");

CREATE INDEX "document_purge_requests_organization_id_document_id_created_at_idx"
  ON "document_purge_requests"("organization_id", "document_id", "created_at");
