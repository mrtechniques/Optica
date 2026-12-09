-- AlterTable
ALTER TABLE "document_storage_reservations"
ADD COLUMN "recovery_claim_token" VARCHAR(80),
ADD COLUMN "recovery_claim_expires_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE UNIQUE INDEX "document_storage_reservations_recovery_claim_token_key" ON "document_storage_reservations"("recovery_claim_token");

-- CreateIndex
CREATE INDEX "document_storage_reservations_recovery_claim_expires_at_idx" ON "document_storage_reservations"("recovery_claim_expires_at");
