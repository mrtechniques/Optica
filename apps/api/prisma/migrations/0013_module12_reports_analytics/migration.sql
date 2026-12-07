-- CreateEnum
CREATE TYPE "AnalyticsReportCategory" AS ENUM ('SALES', 'INVENTORY', 'PROCUREMENT', 'CLINIC', 'SPECTACLE_ORDERS', 'CUSTOMERS', 'FINANCE', 'BRANCHES', 'STAFF');

-- CreateEnum
CREATE TYPE "ReportExportFormat" AS ENUM ('CSV', 'XLSX', 'PDF');

-- CreateEnum
CREATE TYPE "ReportJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED');

-- CreateEnum
CREATE TYPE "ScheduledReportFrequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY');

-- CreateTable
CREATE TABLE "saved_reports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "name" VARCHAR(160) NOT NULL,
    "description" VARCHAR(500),
    "category" "AnalyticsReportCategory" NOT NULL,
    "configuration" JSONB NOT NULL,
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "saved_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "saved_report_executions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "saved_report_id" UUID NOT NULL,
    "executed_by_id" UUID,
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "duration_ms" INTEGER NOT NULL DEFAULT 0,
    "filters" JSONB,
    "executed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_report_executions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "report_export_jobs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "category" "AnalyticsReportCategory" NOT NULL,
    "format" "ReportExportFormat" NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "filters" JSONB,
    "status" "ReportJobStatus" NOT NULL DEFAULT 'PENDING',
    "row_count" INTEGER NOT NULL DEFAULT 0,
    "file_name" VARCHAR(200),
    "mime_type" VARCHAR(120),
    "content" TEXT,
    "failure_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "report_export_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "scheduled_reports" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "saved_report_id" UUID,
    "name" VARCHAR(160) NOT NULL,
    "category" "AnalyticsReportCategory" NOT NULL,
    "format" "ReportExportFormat" NOT NULL DEFAULT 'CSV',
    "frequency" "ScheduledReportFrequency" NOT NULL,
    "delivery_channel" VARCHAR(20) NOT NULL DEFAULT 'EMAIL',
    "recipient_emails" JSONB,
    "recipient_user_ids" JSONB,
    "filters" JSONB,
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "next_run_at" TIMESTAMPTZ(6) NOT NULL,
    "last_run_at" TIMESTAMPTZ(6),
    "last_run_status" VARCHAR(40),
    "last_failure_reason" VARCHAR(500),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "scheduled_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saved_reports_organization_id_category_is_shared_idx" ON "saved_reports"("organization_id", "category", "is_shared");

-- CreateIndex
CREATE INDEX "saved_report_executions_saved_report_id_executed_at_idx" ON "saved_report_executions"("saved_report_id", "executed_at");

-- CreateIndex
CREATE INDEX "report_export_jobs_organization_id_created_by_id_created_at_idx" ON "report_export_jobs"("organization_id", "created_by_id", "created_at");

-- CreateIndex
CREATE INDEX "scheduled_reports_organization_id_is_paused_next_run_at_idx" ON "scheduled_reports"("organization_id", "is_paused", "next_run_at");

-- AddForeignKey
ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_reports" ADD CONSTRAINT "saved_reports_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_report_executions" ADD CONSTRAINT "saved_report_executions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "saved_report_executions" ADD CONSTRAINT "saved_report_executions_saved_report_id_fkey" FOREIGN KEY ("saved_report_id") REFERENCES "saved_reports"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_export_jobs" ADD CONSTRAINT "report_export_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "report_export_jobs" ADD CONSTRAINT "report_export_jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_saved_report_id_fkey" FOREIGN KEY ("saved_report_id") REFERENCES "saved_reports"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Backfill ModuleActivation for 'reports' on existing organizations
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", 'reports', true, NOW(), NOW(), NOW()
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "module_activations" ma
  WHERE ma."organization_id" = o."id" AND ma."module_key" = 'reports'
);

-- Backfill Module 12 permissions for existing OWNER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('analytics.view_dashboard'),
    ('analytics.view_executive'),
    ('analytics.view_sales'),
    ('analytics.view_inventory'),
    ('analytics.view_procurement'),
    ('analytics.view_clinic'),
    ('analytics.view_spectacle_orders'),
    ('analytics.view_customers'),
    ('analytics.view_finance'),
    ('analytics.view_branches'),
    ('analytics.view_staff'),
    ('analytics.create_custom_reports'),
    ('analytics.manage_saved_reports'),
    ('analytics.export_reports'),
    ('analytics.schedule_reports'),
    ('analytics.manage_scheduled_reports'),
    ('analytics.view_sensitive_financial_metrics'),
    ('analytics.view_sensitive_clinical_metrics'),
    ('analytics.view_staff_performance')
) AS p("permission_key")
WHERE r."code" = 'OWNER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );

-- Backfill Module 12 operational permissions for existing MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('analytics.view_dashboard'),
    ('analytics.view_sales'),
    ('analytics.view_inventory'),
    ('analytics.view_procurement'),
    ('analytics.view_clinic'),
    ('analytics.view_spectacle_orders'),
    ('analytics.view_customers'),
    ('analytics.view_staff'),
    ('analytics.export_reports')
) AS p("permission_key")
WHERE r."code" = 'MANAGER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );
