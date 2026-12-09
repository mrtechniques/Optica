-- CreateEnum
CREATE TYPE "DocumentStorageReservationOpType" AS ENUM ('NEW_VERSION', 'RESTORE_VERSION');

-- CreateEnum
CREATE TYPE "DocumentStorageReservationStatus" AS ENUM ('RESERVED', 'IN_PROGRESS', 'COMMITTED', 'RELEASED', 'FAILED', 'EXPIRED');

-- CreateTable
CREATE TABLE "document_storage_reservations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,
    "operation_type" "DocumentStorageReservationOpType" NOT NULL,
    "reserved_bytes" BIGINT NOT NULL,
    "status" "DocumentStorageReservationStatus" NOT NULL DEFAULT 'RESERVED',
    "idempotency_key" VARCHAR(128),
    "lease_owner_token" VARCHAR(80),
    "lease_expires_at" TIMESTAMPTZ(6),
    "storage_provider" VARCHAR(40),
    "attempt_storage_key" VARCHAR(500),
    "quota_committed" BOOLEAN NOT NULL DEFAULT false,
    "quota_released" BOOLEAN NOT NULL DEFAULT false,
    "cleanup_pending" BOOLEAN NOT NULL DEFAULT false,
    "failure_reason" VARCHAR(500),
    "resulting_version_id" UUID,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "committed_at" TIMESTAMPTZ(6),
    "released_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_storage_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "document_storage_reservations_lease_owner_token_key" ON "document_storage_reservations"("lease_owner_token");

-- CreateIndex
CREATE INDEX "document_storage_reservations_organization_id_quota_committed_quota_released_idx" ON "document_storage_reservations"("organization_id", "quota_committed", "quota_released");

-- CreateIndex
CREATE INDEX "document_storage_reservations_organization_id_status_expires_at_idx" ON "document_storage_reservations"("organization_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "document_storage_reservations_document_id_status_idx" ON "document_storage_reservations"("document_id", "status");

-- CreateIndex
CREATE INDEX "document_storage_reservations_cleanup_pending_expires_at_idx" ON "document_storage_reservations"("cleanup_pending", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "document_storage_reservations_organization_id_idempotency_key_key" ON "document_storage_reservations"("organization_id", "idempotency_key");

-- AddForeignKey
ALTER TABLE "document_storage_reservations" ADD CONSTRAINT "document_storage_reservations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_storage_reservations" ADD CONSTRAINT "document_storage_reservations_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_storage_reservations" ADD CONSTRAINT "document_storage_reservations_resulting_version_id_fkey" FOREIGN KEY ("resulting_version_id") REFERENCES "document_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;
