-- CreateEnum
CREATE TYPE "PlatformRole" AS ENUM ('SUPER_ADMIN', 'PLATFORM_ADMIN', 'PLATFORM_SUPPORT', 'PLATFORM_VIEWER');

-- CreateEnum
CREATE TYPE "PlatformAdminStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'INVITED');

-- CreateEnum
CREATE TYPE "SupportAccessMode" AS ENUM ('READ_ONLY', 'LIMITED_SUPPORT');

-- CreateEnum
CREATE TYPE "SupportRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED', 'TERMINATED');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "platform_notes" TEXT,
ADD COLUMN     "suspended_at" TIMESTAMPTZ(6),
ADD COLUMN     "suspended_reason" VARCHAR(500);

-- CreateTable
CREATE TABLE "platform_administrators" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(30),
    "password_hash" TEXT NOT NULL,
    "role" "PlatformRole" NOT NULL DEFAULT 'PLATFORM_VIEWER',
    "status" "PlatformAdminStatus" NOT NULL DEFAULT 'ACTIVE',
    "custom_permissions" JSONB,
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "last_login_at" TIMESTAMPTZ(6),
    "last_login_ip" VARCHAR(64),
    "suspended_at" TIMESTAMPTZ(6),
    "suspended_reason" VARCHAR(500),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_administrators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_sessions" (
    "id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "refresh_token" VARCHAR(512) NOT NULL,
    "user_agent" VARCHAR(500),
    "ip_address" VARCHAR(64),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_invitations" (
    "id" UUID NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(150) NOT NULL,
    "role" "PlatformRole" NOT NULL DEFAULT 'PLATFORM_VIEWER',
    "custom_permissions" JSONB,
    "token_hash" VARCHAR(128) NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "accepted_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_modules" (
    "id" UUID NOT NULL,
    "module_key" VARCHAR(80) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "category" VARCHAR(60) NOT NULL DEFAULT 'OPERATIONS',
    "is_core" BOOLEAN NOT NULL DEFAULT false,
    "is_active_globally" BOOLEAN NOT NULL DEFAULT true,
    "default_enabled" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_modules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_module_entitlements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "module_id" UUID NOT NULL,
    "module_key" VARCHAR(80) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "source" VARCHAR(40) NOT NULL DEFAULT 'PLATFORM_OVERRIDE',
    "notes" VARCHAR(500),
    "granted_by_id" UUID,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organization_module_entitlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_status_history" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "previous_status" VARCHAR(40) NOT NULL,
    "new_status" VARCHAR(40) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "changed_by_id" UUID,
    "changed_by_email" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "id" UUID NOT NULL,
    "setting_key" VARCHAR(80) NOT NULL,
    "platform_name" VARCHAR(120) NOT NULL DEFAULT 'OPTICA SaaS',
    "support_email" VARCHAR(255) NOT NULL DEFAULT 'support@optica.in',
    "support_phone" VARCHAR(30),
    "default_timezone" VARCHAR(60) NOT NULL DEFAULT 'Asia/Kolkata',
    "default_currency" VARCHAR(10) NOT NULL DEFAULT 'INR',
    "default_trial_days" INTEGER NOT NULL DEFAULT 14,
    "maintenance_mode" BOOLEAN NOT NULL DEFAULT false,
    "maintenance_message" VARCHAR(500),
    "allow_self_onboarding" BOOLEAN NOT NULL DEFAULT true,
    "support_session_max_min" INTEGER NOT NULL DEFAULT 60,
    "feature_flags" JSONB,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_audit_logs" (
    "id" UUID NOT NULL,
    "actor_admin_id" UUID,
    "actor_email" VARCHAR(255),
    "actor_role" VARCHAR(40),
    "action" VARCHAR(100) NOT NULL,
    "resource_type" VARCHAR(80) NOT NULL,
    "resource_id" VARCHAR(120),
    "organization_id" UUID,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(500),
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "platform_audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_support_requests" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "approved_by_id" UUID,
    "mode" "SupportAccessMode" NOT NULL DEFAULT 'READ_ONLY',
    "status" "SupportRequestStatus" NOT NULL DEFAULT 'PENDING',
    "reason" VARCHAR(500) NOT NULL,
    "duration_minutes" INTEGER NOT NULL DEFAULT 30,
    "ticket_reference" VARCHAR(80),
    "approved_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "terminated_at" TIMESTAMPTZ(6),
    "termination_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_support_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "platform_administrators_email_key" ON "platform_administrators"("email");

-- CreateIndex
CREATE INDEX "platform_administrators_role_status_idx" ON "platform_administrators"("role", "status");

-- CreateIndex
CREATE UNIQUE INDEX "platform_sessions_refresh_token_key" ON "platform_sessions"("refresh_token");

-- CreateIndex
CREATE INDEX "platform_sessions_admin_id_revoked_at_idx" ON "platform_sessions"("admin_id", "revoked_at");

-- CreateIndex
CREATE INDEX "platform_sessions_expires_at_idx" ON "platform_sessions"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invitations_token_hash_key" ON "platform_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "platform_invitations_email_accepted_at_idx" ON "platform_invitations"("email", "accepted_at");

-- CreateIndex
CREATE UNIQUE INDEX "platform_modules_module_key_key" ON "platform_modules"("module_key");

-- CreateIndex
CREATE INDEX "platform_modules_category_is_active_globally_idx" ON "platform_modules"("category", "is_active_globally");

-- CreateIndex
CREATE INDEX "organization_module_entitlements_module_key_is_enabled_idx" ON "organization_module_entitlements"("module_key", "is_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "organization_module_entitlements_organization_id_module_key_key" ON "organization_module_entitlements"("organization_id", "module_key");

-- CreateIndex
CREATE INDEX "organization_status_history_organization_id_created_at_idx" ON "organization_status_history"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "platform_settings_setting_key_key" ON "platform_settings"("setting_key");

-- CreateIndex
CREATE INDEX "platform_audit_logs_action_created_at_idx" ON "platform_audit_logs"("action", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_logs_actor_admin_id_created_at_idx" ON "platform_audit_logs"("actor_admin_id", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_logs_organization_id_created_at_idx" ON "platform_audit_logs"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "platform_audit_logs_resource_type_resource_id_idx" ON "platform_audit_logs"("resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "platform_support_requests_organization_id_status_idx" ON "platform_support_requests"("organization_id", "status");

-- CreateIndex
CREATE INDEX "platform_support_requests_requested_by_id_status_idx" ON "platform_support_requests"("requested_by_id", "status");

-- AddForeignKey
ALTER TABLE "platform_sessions" ADD CONSTRAINT "platform_sessions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "platform_administrators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_invitations" ADD CONSTRAINT "platform_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "platform_administrators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_module_entitlements" ADD CONSTRAINT "organization_module_entitlements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_module_entitlements" ADD CONSTRAINT "organization_module_entitlements_module_id_fkey" FOREIGN KEY ("module_id") REFERENCES "platform_modules"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_status_history" ADD CONSTRAINT "organization_status_history_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_audit_logs" ADD CONSTRAINT "platform_audit_logs_actor_admin_id_fkey" FOREIGN KEY ("actor_admin_id") REFERENCES "platform_administrators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_support_requests" ADD CONSTRAINT "platform_support_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_support_requests" ADD CONSTRAINT "platform_support_requests_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "platform_administrators"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_support_requests" ADD CONSTRAINT "platform_support_requests_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "platform_administrators"("id") ON DELETE SET NULL ON UPDATE CASCADE;

