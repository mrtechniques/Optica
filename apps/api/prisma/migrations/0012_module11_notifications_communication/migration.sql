-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('IN_APP', 'EMAIL', 'SMS', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "NotificationCategory" AS ENUM ('TRANSACTIONAL', 'REMINDER', 'ALERT', 'MARKETING', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationStatus" AS ENUM ('DRAFT', 'QUEUED', 'PROCESSING', 'SENT', 'DELIVERED', 'READ', 'FAILED', 'RETRY_PENDING', 'CANCELLED', 'SUPPRESSED');

-- CreateEnum
CREATE TYPE "NotificationRecipientType" AS ENUM ('USER', 'CUSTOMER', 'PATIENT', 'SUPPLIER', 'LABORATORY', 'EXTERNAL');

-- CreateEnum
CREATE TYPE "TemplateApprovalStatus" AS ENUM ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ProviderAdapterType" AS ENUM ('MOCK_EMAIL', 'MOCK_SMS', 'MOCK_WHATSAPP', 'IN_APP', 'RESEND', 'SENDGRID', 'MSG91', 'TWILIO', 'WHATSAPP_CLOUD');

-- CreateEnum
CREATE TYPE "NotificationScheduleStatus" AS ENUM ('SCHEDULED', 'PROCESSING', 'COMPLETED', 'CANCELLED', 'FAILED');

-- CreateTable
CREATE TABLE "notification_templates" (
    "id" UUID NOT NULL,
    "organization_id" UUID,
    "branch_id" UUID,
    "code" VARCHAR(80) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "category" "NotificationCategory" NOT NULL DEFAULT 'TRANSACTIONAL',
    "event_key" VARCHAR(100) NOT NULL,
    "language" VARCHAR(16) NOT NULL DEFAULT 'en',
    "subject_template" VARCHAR(300),
    "body_template" TEXT NOT NULL,
    "variables_schema" JSONB,
    "dlt_template_id" VARCHAR(80),
    "whatsapp_template_name" VARCHAR(120),
    "approval_status" "TemplateApprovalStatus" NOT NULL DEFAULT 'DRAFT',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_template_versions" (
    "id" UUID NOT NULL,
    "template_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "subject_template" VARCHAR(300),
    "body_template" TEXT NOT NULL,
    "variables_schema" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_template_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "recipient_type" "NotificationRecipientType" NOT NULL,
    "recipient_id" VARCHAR(120),
    "recipient_user_id" UUID,
    "recipient_contact_snapshot" VARCHAR(320),
    "recipient_name_snapshot" VARCHAR(200),
    "channel" "NotificationChannel" NOT NULL,
    "category" "NotificationCategory" NOT NULL DEFAULT 'TRANSACTIONAL',
    "event_key" VARCHAR(100) NOT NULL,
    "template_id" UUID,
    "template_version" INTEGER,
    "rendered_subject" VARCHAR(300),
    "rendered_body" TEXT NOT NULL,
    "deep_link" VARCHAR(300),
    "source_module" VARCHAR(60),
    "source_entity_type" VARCHAR(80),
    "source_entity_id" VARCHAR(120),
    "status" "NotificationStatus" NOT NULL DEFAULT 'QUEUED',
    "scheduled_for" TIMESTAMPTZ(6),
    "queued_at" TIMESTAMPTZ(6) DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),
    "delivered_at" TIMESTAMPTZ(6),
    "read_at" TIMESTAMPTZ(6),
    "next_retry_at" TIMESTAMPTZ(6),
    "failure_reason" VARCHAR(500),
    "is_permanent_failure" BOOLEAN NOT NULL DEFAULT false,
    "retry_count" INTEGER NOT NULL DEFAULT 0,
    "max_retries" INTEGER NOT NULL DEFAULT 3,
    "provider_message_id" VARCHAR(160),
    "is_mock_delivery" BOOLEAN NOT NULL DEFAULT false,
    "idempotency_key" VARCHAR(180),
    "metadata" JSONB,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_attempts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "attempt_number" INTEGER NOT NULL,
    "provider_adapter" "ProviderAdapterType" NOT NULL,
    "status" VARCHAR(40) NOT NULL,
    "provider_message_id" VARCHAR(160),
    "error_code" VARCHAR(80),
    "error_message" VARCHAR(500),
    "is_permanent_error" BOOLEAN NOT NULL DEFAULT false,
    "response_snapshot" JSONB,
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_preferences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "category" "NotificationCategory" NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "quiet_hours_start" VARCHAR(10),
    "quiet_hours_end" VARCHAR(10),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_preferences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_suppressions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "contact_value" VARCHAR(320) NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "source" VARCHAR(60) NOT NULL DEFAULT 'MANUAL',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_suppressions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_provider_configs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "adapter_type" "ProviderAdapterType" NOT NULL,
    "display_name" VARCHAR(120) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "sender_name" VARCHAR(120),
    "sender_address" VARCHAR(200),
    "sender_id" VARCHAR(40),
    "reply_to_address" VARCHAR(200),
    "encrypted_credentials" TEXT,
    "webhook_secret_hash" VARCHAR(128),
    "last_tested_at" TIMESTAMPTZ(6),
    "last_test_status" VARCHAR(80),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_provider_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_automation_rules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "event_key" VARCHAR(100) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "category" "NotificationCategory" NOT NULL DEFAULT 'TRANSACTIONAL',
    "channels" "NotificationChannel"[],
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "lead_time_minutes" INTEGER NOT NULL DEFAULT 0,
    "template_code" VARCHAR(80),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_automation_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_schedules" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "event_key" VARCHAR(100) NOT NULL,
    "source_module" VARCHAR(60) NOT NULL,
    "source_entity_type" VARCHAR(80) NOT NULL,
    "source_entity_id" VARCHAR(120) NOT NULL,
    "recipient_type" "NotificationRecipientType" NOT NULL,
    "recipient_id" VARCHAR(120) NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "category" "NotificationCategory" NOT NULL DEFAULT 'REMINDER',
    "scheduled_for" TIMESTAMPTZ(6) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    "status" "NotificationScheduleStatus" NOT NULL DEFAULT 'SCHEDULED',
    "idempotency_key" VARCHAR(180) NOT NULL,
    "payload" JSONB NOT NULL,
    "notification_id" UUID,
    "executed_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancel_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "notification_schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_webhook_events" (
    "id" UUID NOT NULL,
    "organization_id" UUID,
    "provider_adapter" "ProviderAdapterType" NOT NULL,
    "provider_event_id" VARCHAR(160) NOT NULL,
    "event_type" VARCHAR(100) NOT NULL,
    "provider_message_id" VARCHAR(160),
    "payload" JSONB NOT NULL,
    "signature_verified" BOOLEAN NOT NULL DEFAULT false,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notification_templates_organization_id_event_key_channel_is_idx" ON "notification_templates"("organization_id", "event_key", "channel", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "notification_templates_organization_id_code_channel_languag_key" ON "notification_templates"("organization_id", "code", "channel", "language");

-- CreateIndex
CREATE UNIQUE INDEX "notification_template_versions_template_id_version_key" ON "notification_template_versions"("template_id", "version");

-- CreateIndex
CREATE INDEX "notifications_organization_id_recipient_user_id_status_read_idx" ON "notifications"("organization_id", "recipient_user_id", "status", "read_at");

-- CreateIndex
CREATE INDEX "notifications_organization_id_channel_status_created_at_idx" ON "notifications"("organization_id", "channel", "status", "created_at");

-- CreateIndex
CREATE INDEX "notifications_status_next_retry_at_idx" ON "notifications"("status", "next_retry_at");

-- CreateIndex
CREATE INDEX "notifications_provider_message_id_idx" ON "notifications"("provider_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_organization_id_idempotency_key_key" ON "notifications"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "notification_attempts_notification_id_attempt_number_idx" ON "notification_attempts"("notification_id", "attempt_number");

-- CreateIndex
CREATE UNIQUE INDEX "notification_preferences_organization_id_user_id_channel_ca_key" ON "notification_preferences"("organization_id", "user_id", "channel", "category");

-- CreateIndex
CREATE UNIQUE INDEX "notification_suppressions_organization_id_channel_contact_v_key" ON "notification_suppressions"("organization_id", "channel", "contact_value");

-- CreateIndex
CREATE INDEX "notification_provider_configs_organization_id_channel_is_en_idx" ON "notification_provider_configs"("organization_id", "channel", "is_enabled");

-- CreateIndex
CREATE UNIQUE INDEX "notification_provider_configs_organization_id_channel_adapt_key" ON "notification_provider_configs"("organization_id", "channel", "adapter_type");

-- CreateIndex
CREATE UNIQUE INDEX "notification_automation_rules_organization_id_event_key_key" ON "notification_automation_rules"("organization_id", "event_key");

-- CreateIndex
CREATE INDEX "notification_schedules_organization_id_source_entity_type_s_idx" ON "notification_schedules"("organization_id", "source_entity_type", "source_entity_id", "status");

-- CreateIndex
CREATE INDEX "notification_schedules_status_scheduled_for_idx" ON "notification_schedules"("status", "scheduled_for");

-- CreateIndex
CREATE UNIQUE INDEX "notification_schedules_organization_id_idempotency_key_key" ON "notification_schedules"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "notification_webhook_events_provider_message_id_idx" ON "notification_webhook_events"("provider_message_id");

-- CreateIndex
CREATE UNIQUE INDEX "notification_webhook_events_provider_adapter_provider_event_key" ON "notification_webhook_events"("provider_adapter", "provider_event_id");

-- AddForeignKey
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_templates" ADD CONSTRAINT "notification_templates_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_template_versions" ADD CONSTRAINT "notification_template_versions_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "notification_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "notification_templates"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_attempts" ADD CONSTRAINT "notification_attempts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_attempts" ADD CONSTRAINT "notification_attempts_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_suppressions" ADD CONSTRAINT "notification_suppressions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_provider_configs" ADD CONSTRAINT "notification_provider_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_automation_rules" ADD CONSTRAINT "notification_automation_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_schedules" ADD CONSTRAINT "notification_schedules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_schedules" ADD CONSTRAINT "notification_schedules_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_webhook_events" ADD CONSTRAINT "notification_webhook_events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Backfill ModuleActivation for 'notifications' on existing organizations
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", 'notifications', true, NOW(), NOW(), NOW()
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "module_activations" ma
  WHERE ma."organization_id" = o."id" AND ma."module_key" = 'notifications'
);

-- Backfill Module 11 permissions for existing OWNER roles (all 11 permissions)
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('notifications.view_inbox'),
    ('notifications.view_history'),
    ('notifications.send'),
    ('notifications.manage_templates'),
    ('notifications.approve_templates'),
    ('notifications.manage_providers'),
    ('notifications.manage_preferences'),
    ('notifications.manage_automation'),
    ('notifications.manage_schedules'),
    ('notifications.view_delivery_logs'),
    ('notifications.retry_delivery')
) AS p("permission_key")
WHERE r."code" = 'OWNER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );

-- Backfill Module 11 operational permissions for existing MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('notifications.view_inbox'),
    ('notifications.view_history'),
    ('notifications.send'),
    ('notifications.manage_preferences'),
    ('notifications.manage_schedules'),
    ('notifications.view_delivery_logs'),
    ('notifications.retry_delivery')
) AS p("permission_key")
WHERE r."code" = 'MANAGER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );
