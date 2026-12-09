-- AlterTable
ALTER TABLE "document_upload_sessions" ADD COLUMN     "quota_committed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "quota_released" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "document_upload_attempts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "upload_session_id" UUID NOT NULL,
    "lease_owner_token" VARCHAR(80) NOT NULL,
    "storage_provider" VARCHAR(40) NOT NULL,
    "storage_key" VARCHAR(500) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    "cleanup_pending" BOOLEAN NOT NULL DEFAULT false,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),

    CONSTRAINT "document_upload_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_upload_attempts_lease_owner_token_key" ON "document_upload_attempts"("lease_owner_token");

-- CreateIndex
CREATE UNIQUE INDEX "document_upload_attempts_storage_key_key" ON "document_upload_attempts"("storage_key");

-- CreateIndex
CREATE INDEX "document_upload_attempts_upload_session_id_status_idx" ON "document_upload_attempts"("upload_session_id", "status");

-- CreateIndex
CREATE INDEX "document_upload_attempts_organization_id_cleanup_pending_idx" ON "document_upload_attempts"("organization_id", "cleanup_pending");

-- AddForeignKey
ALTER TABLE "document_upload_attempts" ADD CONSTRAINT "document_upload_attempts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_upload_attempts" ADD CONSTRAINT "document_upload_attempts_upload_session_id_fkey" FOREIGN KEY ("upload_session_id") REFERENCES "document_upload_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

