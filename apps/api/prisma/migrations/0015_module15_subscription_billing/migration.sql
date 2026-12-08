-- CreateEnum
CREATE TYPE "PaymentGatewayType" AS ENUM ('MOCK_SANDBOX', 'RAZORPAY', 'CASHFREE');

-- CreateEnum
CREATE TYPE "SubscriptionPaymentStatus" AS ENUM ('CREATED', 'PENDING', 'AUTHORIZED', 'CAPTURED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "SubscriptionInvoiceStatus" AS ENUM ('DRAFT', 'ISSUED', 'PAID', 'PARTIALLY_PAID', 'VOID', 'CREDITED');

-- CreateEnum
CREATE TYPE "SubscriptionRefundStatus" AS ENUM ('REQUESTED', 'APPROVED', 'REJECTED', 'PROCESSED', 'FAILED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SubscriptionStatus" ADD VALUE 'PENDING';
ALTER TYPE "SubscriptionStatus" ADD VALUE 'GRACE_PERIOD';
ALTER TYPE "SubscriptionStatus" ADD VALUE 'SUSPENDED';

-- AlterTable
ALTER TABLE "subscription_plans" ADD COLUMN     "display_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "features" JSONB,
ADD COLUMN     "is_custom" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "is_public" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "max_storage_mb" INTEGER,
ADD COLUMN     "monthly_transaction_limit" INTEGER,
ADD COLUMN     "trial_days" INTEGER NOT NULL DEFAULT 14;

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "auto_renew" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "billing_address" VARCHAR(500),
ADD COLUMN     "billing_email" VARCHAR(255),
ADD COLUMN     "billing_gstin" VARCHAR(20),
ADD COLUMN     "billing_name" VARCHAR(200),
ADD COLUMN     "billing_phone" VARCHAR(30),
ADD COLUMN     "billing_state_code" VARCHAR(10),
ADD COLUMN     "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "cancellation_reason" VARCHAR(500),
ADD COLUMN     "cancelled_at" TIMESTAMPTZ(6),
ADD COLUMN     "current_period_end" TIMESTAMPTZ(6),
ADD COLUMN     "current_period_start" TIMESTAMPTZ(6),
ADD COLUMN     "grace_ends_at" TIMESTAMPTZ(6),
ADD COLUMN     "next_billing_date" TIMESTAMPTZ(6),
ADD COLUMN     "plan_version_id" UUID,
ADD COLUMN     "user_limit_override" INTEGER;

-- CreateTable
CREATE TABLE "subscription_plan_versions" (
    "id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "version_number" INTEGER NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "monthly_price" DECIMAL(14,2) NOT NULL,
    "annual_price" DECIMAL(14,2) NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "max_branches" INTEGER,
    "max_users" INTEGER,
    "max_storage_mb" INTEGER,
    "monthly_transaction_limit" INTEGER,
    "included_modules" TEXT[],
    "features" JSONB,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_plan_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_history" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "event_type" VARCHAR(60) NOT NULL,
    "previous_status" "SubscriptionStatus",
    "new_status" "SubscriptionStatus",
    "previous_plan_id" UUID,
    "new_plan_id" UUID,
    "previous_cycle" "BillingCycle",
    "new_cycle" "BillingCycle",
    "actor_type" VARCHAR(30) NOT NULL DEFAULT 'SYSTEM',
    "actor_id" UUID,
    "actor_email" VARCHAR(255),
    "reason" VARCHAR(500),
    "payment_reference" VARCHAR(120),
    "metadata" JSONB,
    "effective_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_billing_configs" (
    "id" UUID NOT NULL,
    "config_key" VARCHAR(40) NOT NULL DEFAULT 'GLOBAL',
    "platform_legal_name" VARCHAR(200) NOT NULL DEFAULT 'OPTICA Technologies Pvt. Ltd.',
    "billing_address" VARCHAR(500),
    "platform_state_code" VARCHAR(10) NOT NULL DEFAULT '27',
    "platform_gstin" VARCHAR(20),
    "hsn_sac_code" VARCHAR(20) NOT NULL DEFAULT '998314',
    "gst_enabled" BOOLEAN NOT NULL DEFAULT true,
    "gst_rate_percent" DECIMAL(5,2) NOT NULL DEFAULT 18.00,
    "invoice_prefix" VARCHAR(20) NOT NULL DEFAULT 'OPT-SUB',
    "credit_note_prefix" VARCHAR(20) NOT NULL DEFAULT 'OPT-CN',
    "next_invoice_sequence" INTEGER NOT NULL DEFAULT 1,
    "default_currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "active_gateway" "PaymentGatewayType" NOT NULL DEFAULT 'MOCK_SANDBOX',
    "trials_enabled" BOOLEAN NOT NULL DEFAULT true,
    "default_trial_days" INTEGER NOT NULL DEFAULT 14,
    "grace_period_days" INTEGER NOT NULL DEFAULT 7,
    "allow_immediate_downgrade" BOOLEAN NOT NULL DEFAULT false,
    "allow_refunds" BOOLEAN NOT NULL DEFAULT true,
    "refund_window_days" INTEGER NOT NULL DEFAULT 14,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_billing_configs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_provider_configurations" (
    "id" UUID NOT NULL,
    "gateway" "PaymentGatewayType" NOT NULL,
    "display_name" VARCHAR(100) NOT NULL,
    "is_enabled" BOOLEAN NOT NULL DEFAULT false,
    "is_sandbox" BOOLEAN NOT NULL DEFAULT true,
    "encrypted_credentials" TEXT,
    "webhook_secret_hash" VARCHAR(128),
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_provider_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_invoices" (
    "id" UUID NOT NULL,
    "invoice_number" VARCHAR(60) NOT NULL,
    "subscription_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "status" "SubscriptionInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "is_credit_note" BOOLEAN NOT NULL DEFAULT false,
    "related_invoice_id" UUID,
    "idempotency_key" VARCHAR(140),
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "platform_legal_name" VARCHAR(200) NOT NULL,
    "platform_billing_address" VARCHAR(500),
    "platform_gstin" VARCHAR(20),
    "org_billing_name" VARCHAR(200) NOT NULL,
    "org_billing_address" VARCHAR(500),
    "org_billing_gstin" VARCHAR(20),
    "org_state_code" VARCHAR(10),
    "plan_name_snapshot" VARCHAR(120) NOT NULL,
    "billing_cycle" "BillingCycle" NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "base_amount" DECIMAL(14,2) NOT NULL,
    "proration_credit" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(14,2) NOT NULL,
    "cgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "amount_paid" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMPTZ(6),
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_invoice_lines" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "hsn_sac_code" VARCHAR(20),
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "unit_amount" DECIMAL(14,2) NOT NULL,
    "taxable" DECIMAL(14,2) NOT NULL,
    "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "subscription_invoice_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_payments" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "invoice_id" UUID,
    "gateway" "PaymentGatewayType" NOT NULL,
    "status" "SubscriptionPaymentStatus" NOT NULL DEFAULT 'CREATED',
    "is_sandbox" BOOLEAN NOT NULL DEFAULT true,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "provider_order_id" VARCHAR(120),
    "provider_payment_id" VARCHAR(120),
    "idempotency_key" VARCHAR(140) NOT NULL,
    "failure_code" VARCHAR(80),
    "failure_reason" VARCHAR(500),
    "purpose" VARCHAR(60) NOT NULL DEFAULT 'SUBSCRIPTION_ACTIVATION',
    "target_plan_id" UUID,
    "target_cycle" "BillingCycle",
    "captured_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_webhook_events" (
    "id" UUID NOT NULL,
    "gateway" "PaymentGatewayType" NOT NULL,
    "provider_event_id" VARCHAR(160) NOT NULL,
    "event_type" VARCHAR(100) NOT NULL,
    "provider_order_id" VARCHAR(120),
    "provider_payment_id" VARCHAR(120),
    "signature_verified" BOOLEAN NOT NULL DEFAULT false,
    "processing_status" VARCHAR(40) NOT NULL DEFAULT 'RECEIVED',
    "failure_reason" VARCHAR(500),
    "payload" JSONB NOT NULL,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_webhook_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_refunds" (
    "id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "invoice_id" UUID,
    "organization_id" UUID NOT NULL,
    "status" "SubscriptionRefundStatus" NOT NULL DEFAULT 'REQUESTED',
    "amount" DECIMAL(14,2) NOT NULL,
    "currency_code" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "reason" VARCHAR(500) NOT NULL,
    "provider_refund_id" VARCHAR(120),
    "requested_by_id" UUID,
    "approved_by_id" UUID,
    "processed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subscription_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subscription_usage_snapshots" (
    "id" UUID NOT NULL,
    "subscription_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "active_branches_count" INTEGER NOT NULL DEFAULT 0,
    "active_users_count" INTEGER NOT NULL DEFAULT 0,
    "monthly_invoices_count" INTEGER NOT NULL DEFAULT 0,
    "storage_used_mb" INTEGER NOT NULL DEFAULT 0,
    "captured_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "subscription_usage_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "subscription_plan_versions_plan_id_version_number_key" ON "subscription_plan_versions"("plan_id", "version_number");

-- CreateIndex
CREATE INDEX "subscription_history_subscription_id_created_at_idx" ON "subscription_history"("subscription_id", "created_at");

-- CreateIndex
CREATE INDEX "subscription_history_organization_id_created_at_idx" ON "subscription_history"("organization_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_billing_configs_config_key_key" ON "subscription_billing_configs"("config_key");

-- CreateIndex
CREATE UNIQUE INDEX "payment_provider_configurations_gateway_key" ON "payment_provider_configurations"("gateway");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_invoice_number_key" ON "subscription_invoices"("invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_invoices_idempotency_key_key" ON "subscription_invoices"("idempotency_key");

-- CreateIndex
CREATE INDEX "subscription_invoices_organization_id_issued_at_idx" ON "subscription_invoices"("organization_id", "issued_at");

-- CreateIndex
CREATE INDEX "subscription_invoices_subscription_id_status_idx" ON "subscription_invoices"("subscription_id", "status");

-- CreateIndex
CREATE INDEX "subscription_invoice_lines_invoice_id_idx" ON "subscription_invoice_lines"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_provider_order_id_key" ON "subscription_payments"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_provider_payment_id_key" ON "subscription_payments"("provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_payments_idempotency_key_key" ON "subscription_payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "subscription_payments_organization_id_created_at_idx" ON "subscription_payments"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "subscription_payments_status_idx" ON "subscription_payments"("status");

-- CreateIndex
CREATE INDEX "payment_webhook_events_provider_order_id_idx" ON "payment_webhook_events"("provider_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_webhook_events_gateway_provider_event_id_key" ON "payment_webhook_events"("gateway", "provider_event_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_refunds_provider_refund_id_key" ON "subscription_refunds"("provider_refund_id");

-- CreateIndex
CREATE INDEX "subscription_refunds_organization_id_status_idx" ON "subscription_refunds"("organization_id", "status");

-- CreateIndex
CREATE INDEX "subscription_usage_snapshots_organization_id_captured_at_idx" ON "subscription_usage_snapshots"("organization_id", "captured_at");

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_plan_version_id_fkey" FOREIGN KEY ("plan_version_id") REFERENCES "subscription_plan_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_plan_versions" ADD CONSTRAINT "subscription_plan_versions_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_history" ADD CONSTRAINT "subscription_history_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoices" ADD CONSTRAINT "subscription_invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_invoice_lines" ADD CONSTRAINT "subscription_invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "subscription_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_payments" ADD CONSTRAINT "subscription_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "subscription_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_refunds" ADD CONSTRAINT "subscription_refunds_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "subscription_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_refunds" ADD CONSTRAINT "subscription_refunds_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "subscription_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_refunds" ADD CONSTRAINT "subscription_refunds_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscription_usage_snapshots" ADD CONSTRAINT "subscription_usage_snapshots_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

