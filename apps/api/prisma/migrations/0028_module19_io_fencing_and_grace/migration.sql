-- AlterTable
ALTER TABLE "document_storage_reservations"
ADD COLUMN "io_started_at" TIMESTAMPTZ(6),
ADD COLUMN "io_completed_at" TIMESTAMPTZ(6),
ADD COLUMN "io_outcome" VARCHAR(40);
