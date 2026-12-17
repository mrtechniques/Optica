-- Phase 6.4.5.2.4: Scoped Legal Hold Cases & Append-Only Legal Hold Events

CREATE TYPE "LegalHoldScopeType" AS ENUM (
  'DOCUMENT',
  'CUSTOMER',
  'PATIENT',
  'INVOICE',
  'ORGANIZATION'
);

CREATE TYPE "LegalHoldCaseStatus" AS ENUM (
  'ACTIVE',
  'RELEASED'
);

CREATE TYPE "LegalHoldEventAction" AS ENUM (
  'PLACED',
  'EXTENDED',
  'RELEASED'
);

CREATE TABLE "legal_hold_cases" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "scope_type" "LegalHoldScopeType" NOT NULL,
  "target_id" UUID NOT NULL,
  "reason" VARCHAR(500) NOT NULL,
  "reference_number" VARCHAR(120),
  "status" "LegalHoldCaseStatus" NOT NULL DEFAULT 'ACTIVE',
  "placed_by_id" UUID,
  "placed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "released_by_id" UUID,
  "released_at" TIMESTAMPTZ(6),
  "release_reason" VARCHAR(500),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "legal_hold_cases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "legal_hold_cases_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "legal_hold_cases_placed_by_id_fkey" FOREIGN KEY ("placed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "legal_hold_cases_released_by_id_fkey" FOREIGN KEY ("released_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "legal_hold_cases_organization_id_scope_type_target_id_status_idx"
  ON "legal_hold_cases"("organization_id", "scope_type", "target_id", "status");
CREATE INDEX "legal_hold_cases_organization_id_status_placed_at_idx"
  ON "legal_hold_cases"("organization_id", "status", "placed_at");

CREATE TABLE "legal_hold_events" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "legal_hold_case_id" UUID NOT NULL,
  "action" "LegalHoldEventAction" NOT NULL,
  "actor_id" UUID,
  "reason" VARCHAR(500) NOT NULL,
  "metadata" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "legal_hold_events_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "legal_hold_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "legal_hold_events_legal_hold_case_id_fkey" FOREIGN KEY ("legal_hold_case_id") REFERENCES "legal_hold_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "legal_hold_events_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "legal_hold_events_organization_id_legal_hold_case_id_created_at_idx"
  ON "legal_hold_events"("organization_id", "legal_hold_case_id", "created_at");

CREATE OR REPLACE FUNCTION prevent_legal_hold_event_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'legal_hold_events is append-only and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_legal_hold_events_immutable
  BEFORE UPDATE OR DELETE ON "legal_hold_events"
  FOR EACH ROW
  EXECUTE FUNCTION prevent_legal_hold_event_mutation();
