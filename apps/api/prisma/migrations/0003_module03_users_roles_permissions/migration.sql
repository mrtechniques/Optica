-- CreateEnum
CREATE TYPE "RoleScope" AS ENUM ('ORGANIZATION', 'BRANCH');

-- DropIndex
DROP INDEX "roles_organization_id_idx";

-- AlterTable
ALTER TABLE "organization_memberships" ADD COLUMN     "suspended_at" TIMESTAMPTZ(6),
ADD COLUMN     "suspended_by_id" UUID,
ADD COLUMN     "suspension_reason" VARCHAR(500);

-- AlterTable
ALTER TABLE "roles" ADD COLUMN     "created_by_id" UUID,
ADD COLUMN     "deleted_at" TIMESTAMPTZ(6),
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "scope" "RoleScope" NOT NULL DEFAULT 'ORGANIZATION';

-- CreateIndex
CREATE INDEX "roles_organization_id_is_active_idx" ON "roles"("organization_id", "is_active");

-- AddForeignKey
ALTER TABLE "roles" ADD CONSTRAINT "roles_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

