-- AlterTable
ALTER TABLE "document_upload_sessions" ADD COLUMN     "cleanup_pending" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lease_expires_at" TIMESTAMPTZ(6),
ADD COLUMN     "lease_owner_token" VARCHAR(80);

-- CreateIndex
CREATE INDEX "document_upload_sessions_status_lease_expires_at_idx" ON "document_upload_sessions"("status", "lease_expires_at");

-- CreateIndex
CREATE INDEX "document_upload_sessions_organization_id_cleanup_pending_idx" ON "document_upload_sessions"("organization_id", "cleanup_pending");

