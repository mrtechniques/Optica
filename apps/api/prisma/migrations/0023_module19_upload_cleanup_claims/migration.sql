-- Module 19 Phase 6.2: Additive cleanup claim and bounded retry tracking

ALTER TABLE "document_upload_sessions"
  ADD COLUMN IF NOT EXISTS "cleanup_claim_token" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "cleanup_claimed_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cleanup_claim_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cleanup_attempt_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "last_cleanup_attempt_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "last_cleanup_error" VARCHAR(500);

CREATE INDEX IF NOT EXISTS "document_upload_sessions_cleanup_claim_expires_at_idx"
  ON "document_upload_sessions"("cleanup_claim_expires_at");

ALTER TABLE "document_upload_attempts"
  ADD COLUMN IF NOT EXISTS "cleanup_claim_token" VARCHAR(80),
  ADD COLUMN IF NOT EXISTS "cleanup_claimed_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cleanup_claim_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "cleanup_attempt_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "last_cleanup_attempt_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "last_cleanup_error" VARCHAR(500);

CREATE INDEX IF NOT EXISTS "document_upload_attempts_cleanup_claim_expires_at_idx"
  ON "document_upload_attempts"("cleanup_claim_expires_at");
