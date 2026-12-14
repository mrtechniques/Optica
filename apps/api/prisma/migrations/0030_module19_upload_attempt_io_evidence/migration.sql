-- AlterTable
ALTER TABLE "document_upload_attempts" ADD COLUMN     "io_started_at" TIMESTAMPTZ(6),
ADD COLUMN     "io_completed_at" TIMESTAMPTZ(6),
ADD COLUMN     "io_outcome" VARCHAR(40),
ADD COLUMN     "cleanup_state" VARCHAR(40),
ADD COLUMN     "cleanup_completed_at" TIMESTAMPTZ(6),
ADD COLUMN     "cleanup_retry_eligible_at" TIMESTAMPTZ(6),
ADD COLUMN     "last_cleanup_result" VARCHAR(500);

-- CreateIndex
CREATE INDEX "document_upload_attempts_cleanup_state_cleanup_retry_eligib_idx" ON "document_upload_attempts"("cleanup_state", "cleanup_retry_eligible_at");
