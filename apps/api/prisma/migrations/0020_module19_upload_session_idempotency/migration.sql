-- AlterTable
ALTER TABLE "document_upload_sessions" ADD COLUMN     "category_code" VARCHAR(80),
ADD COLUMN     "idempotency_key" VARCHAR(120),
ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "original_file_name" VARCHAR(255),
ADD COLUMN     "request_hash" VARCHAR(64),
ADD COLUMN     "title" VARCHAR(255);

-- CreateIndex
CREATE UNIQUE INDEX "document_upload_sessions_organization_id_idempotency_key_key" ON "document_upload_sessions"("organization_id", "idempotency_key");

