-- AlterTable
ALTER TABLE "document_storage_reservations"
ADD COLUMN "cleanup_state" VARCHAR(40),
ADD COLUMN "last_cleanup_attempt_at" TIMESTAMPTZ(6),
ADD COLUMN "last_cleanup_result" VARCHAR(500),
ADD COLUMN "cleanup_completed_at" TIMESTAMPTZ(6),
ADD COLUMN "cleanup_retry_eligible_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "document_storage_reservations_cleanup_state_cleanup_retry_eligible_at_idx" ON "document_storage_reservations"("cleanup_state", "cleanup_retry_eligible_at");
