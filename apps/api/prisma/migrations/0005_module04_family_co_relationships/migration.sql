-- CreateEnum
CREATE TYPE "CustomerRelationshipType" AS ENUM ('FATHER', 'MOTHER', 'SON', 'DAUGHTER', 'HUSBAND', 'WIFE', 'BROTHER', 'SISTER', 'GUARDIAN', 'DEPENDENT', 'OTHER');

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "care_of_name" VARCHAR(200),
ADD COLUMN     "primary_account_holder_id" UUID;

-- CreateTable
CREATE TABLE "customer_relationships" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "related_customer_id" UUID NOT NULL,
    "relationship_type" "CustomerRelationshipType" NOT NULL,
    "relationship_description" VARCHAR(200),
    "is_primary_contact" BOOLEAN NOT NULL DEFAULT false,
    "is_authorized_representative" BOOLEAN NOT NULL DEFAULT false,
    "branch_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_relationships_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customer_relationships_organization_id_customer_id_idx" ON "customer_relationships"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "customer_relationships_organization_id_related_customer_id_idx" ON "customer_relationships"("organization_id", "related_customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "customer_relationships_organization_id_customer_id_related__key" ON "customer_relationships"("organization_id", "customer_id", "related_customer_id", "relationship_type");

-- CreateIndex
CREATE INDEX "customers_organization_id_care_of_name_idx" ON "customers"("organization_id", "care_of_name");

-- CreateIndex
CREATE INDEX "customers_organization_id_primary_account_holder_id_idx" ON "customers"("organization_id", "primary_account_holder_id");

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_primary_account_holder_id_fkey" FOREIGN KEY ("primary_account_holder_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_relationships" ADD CONSTRAINT "customer_relationships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_relationships" ADD CONSTRAINT "customer_relationships_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_relationships" ADD CONSTRAINT "customer_relationships_related_customer_id_fkey" FOREIGN KEY ("related_customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_relationships" ADD CONSTRAINT "customer_relationships_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_relationships" ADD CONSTRAINT "customer_relationships_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enforce database-level non-self relationship and non-self account holder checks
ALTER TABLE "customer_relationships" ADD CONSTRAINT "customer_relationships_no_self_relation" CHECK ("customer_id" <> "related_customer_id");
ALTER TABLE "customers" ADD CONSTRAINT "customers_no_self_primary_holder" CHECK ("primary_account_holder_id" IS NULL OR "primary_account_holder_id" <> "id");

