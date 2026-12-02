-- AlterEnum
ALTER TYPE "OrganizationStatus" ADD VALUE 'INACTIVE';

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "branch_type" VARCHAR(60) NOT NULL DEFAULT 'RETAIL_AND_CLINIC',
ADD COLUMN     "contact_person" VARCHAR(120),
ADD COLUMN     "manager_id" UUID,
ADD COLUMN     "opening_date" DATE;

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "address_line1" VARCHAR(255),
ADD COLUMN     "address_line2" VARCHAR(255),
ADD COLUMN     "business_type" VARCHAR(80),
ADD COLUMN     "city" VARCHAR(100),
ADD COLUMN     "code" VARCHAR(40),
ADD COLUMN     "contact_email" VARCHAR(320),
ADD COLUMN     "contact_phone" VARCHAR(30),
ADD COLUMN     "default_branch_id" UUID,
ADD COLUMN     "is_gst_registered" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "logo_url" VARCHAR(500),
ADD COLUMN     "postal_code" VARCHAR(20),
ADD COLUMN     "registration_number" VARCHAR(100),
ADD COLUMN     "state" VARCHAR(100),
ADD COLUMN     "website" VARCHAR(255);

-- CreateIndex
CREATE INDEX "branches_manager_id_idx" ON "branches"("manager_id");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_code_key" ON "organizations"("code");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_default_branch_id_fkey" FOREIGN KEY ("default_branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

