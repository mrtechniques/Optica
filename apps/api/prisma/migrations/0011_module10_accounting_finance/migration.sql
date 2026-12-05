-- CreateEnum
CREATE TYPE "AccountNature" AS ENUM ('ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "AccountSubtype" AS ENUM ('CURRENT_ASSET', 'FIXED_ASSET', 'BANK', 'CASH', 'SUNDRY_DEBTOR', 'STOCK_IN_HAND', 'INPUT_TAX_CREDIT', 'CURRENT_LIABILITY', 'LONG_TERM_LIABILITY', 'SUNDRY_CREDITOR', 'DUTIES_AND_TAXES', 'CAPITAL', 'RETAINED_EARNINGS', 'DIRECT_INCOME', 'INDIRECT_INCOME', 'SALES_ACCOUNT', 'DIRECT_EXPENSE', 'INDIRECT_EXPENSE', 'PURCHASE_ACCOUNT', 'COST_OF_GOODS_SOLD', 'DEPRECIATION');

-- CreateEnum
CREATE TYPE "VoucherType" AS ENUM ('PAYMENT', 'RECEIPT', 'CONTRA', 'JOURNAL', 'SALES', 'PURCHASE', 'CREDIT_NOTE', 'DEBIT_NOTE', 'OPENING_BALANCE', 'STOCK_JOURNAL', 'DEPRECIATION');

-- CreateEnum
CREATE TYPE "VoucherStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'POSTED', 'REVERSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AccountingPeriodStatus" AS ENUM ('OPEN', 'CLOSED', 'LOCKED');

-- CreateEnum
CREATE TYPE "DepreciationMethod" AS ENUM ('STRAIGHT_LINE', 'WRITTEN_DOWN_VALUE');

-- CreateEnum
CREATE TYPE "GstEntryDirection" AS ENUM ('OUTPUT', 'INPUT');

-- CreateTable
CREATE TABLE "accounting_number_sequences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sequence_key" VARCHAR(120) NOT NULL,
    "prefix" VARCHAR(32) NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounting_number_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_settings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "is_initialized" BOOLEAN NOT NULL DEFAULT false,
    "financial_year_start_month" INTEGER NOT NULL DEFAULT 4,
    "require_voucher_approval" BOOLEAN NOT NULL DEFAULT false,
    "allow_voucher_self_approval" BOOLEAN NOT NULL DEFAULT false,
    "voucher_approval_threshold" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounting_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fiscal_years" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "is_current" BOOLEAN NOT NULL DEFAULT false,
    "is_closed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fiscal_years_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_periods" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "fiscal_year_id" UUID NOT NULL,
    "period_code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" "AccountingPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "locked_by_id" UUID,
    "locked_at" TIMESTAMPTZ(6),
    "lock_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounting_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "account_groups" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "nature" "AccountNature" NOT NULL,
    "parent_group_id" UUID,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "account_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_accounts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "group_id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "nature" "AccountNature" NOT NULL,
    "subtype" "AccountSubtype" NOT NULL,
    "system_code" VARCHAR(60),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "description" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ledger_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ledger_opening_balances" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "fiscal_year_id" UUID NOT NULL,
    "ledger_account_id" UUID NOT NULL,
    "debit_balance" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "credit_balance" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ledger_opening_balances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cost_centres" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "category" VARCHAR(40) NOT NULL DEFAULT 'BRANCH',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cost_centres_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_vouchers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "fiscal_year_id" UUID NOT NULL,
    "period_id" UUID NOT NULL,
    "voucher_number" VARCHAR(50) NOT NULL,
    "voucher_type" "VoucherType" NOT NULL,
    "status" "VoucherStatus" NOT NULL DEFAULT 'DRAFT',
    "voucher_date" DATE NOT NULL,
    "transaction_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reference_number" VARCHAR(120),
    "narration" TEXT,
    "total_debit" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "total_credit" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "source_module" VARCHAR(60),
    "source_record_id" VARCHAR(120),
    "source_event" VARCHAR(80),
    "reversed_voucher_id" UUID,
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "posted_by_id" UUID,
    "posted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "accounting_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_voucher_lines" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "ledger_account_id" UUID NOT NULL,
    "cost_centre_id" UUID,
    "debit_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "credit_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "narration" VARCHAR(500),
    "party_type" VARCHAR(40),
    "party_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_voucher_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounting_posting_references" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "source_module" VARCHAR(60) NOT NULL,
    "source_record_id" VARCHAR(120) NOT NULL,
    "source_event" VARCHAR(80) NOT NULL,
    "idempotency_key" VARCHAR(160) NOT NULL,
    "voucher_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "accounting_posting_references_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gst_transactions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "direction" "GstEntryDirection" NOT NULL,
    "source_module" VARCHAR(60) NOT NULL,
    "source_record_id" VARCHAR(120) NOT NULL,
    "document_number" VARCHAR(60) NOT NULL,
    "document_date" DATE NOT NULL,
    "party_gstin" VARCHAR(20),
    "is_inter_state" BOOLEAN NOT NULL DEFAULT false,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "total_tax" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "voucher_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "gst_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_accounts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "ledger_account_id" UUID NOT NULL,
    "account_name" VARCHAR(160) NOT NULL,
    "bank_name" VARCHAR(160) NOT NULL,
    "account_number" VARCHAR(60) NOT NULL,
    "ifsc_code" VARCHAR(20),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bank_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_transactions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "transaction_date" DATE NOT NULL,
    "description" VARCHAR(300) NOT NULL,
    "reference_number" VARCHAR(120),
    "deposit_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "withdrawal_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "is_reconciled" BOOLEAN NOT NULL DEFAULT false,
    "matched_voucher_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_reconciliations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "bank_account_id" UUID NOT NULL,
    "statement_date" DATE NOT NULL,
    "statement_balance" DECIMAL(16,2) NOT NULL,
    "book_balance" DECIMAL(16,2) NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_reconciliations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_reconciliation_lines" (
    "id" UUID NOT NULL,
    "reconciliation_id" UUID NOT NULL,
    "bank_transaction_id" UUID NOT NULL,
    "matched_voucher_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bank_reconciliation_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixed_asset_categories" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "depreciation_method" "DepreciationMethod" NOT NULL DEFAULT 'STRAIGHT_LINE',
    "useful_life_years" INTEGER NOT NULL DEFAULT 5,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fixed_asset_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixed_assets" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "category_id" UUID NOT NULL,
    "asset_code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "acquisition_date" DATE NOT NULL,
    "purchase_value" DECIMAL(16,2) NOT NULL,
    "residual_value" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "accumulated_depreciation" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "useful_life_years" INTEGER NOT NULL DEFAULT 5,
    "depreciation_method" "DepreciationMethod" NOT NULL DEFAULT 'STRAIGHT_LINE',
    "status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fixed_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asset_depreciation_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "asset_id" UUID NOT NULL,
    "depreciation_date" DATE NOT NULL,
    "depreciation_amount" DECIMAL(16,2) NOT NULL,
    "voucher_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asset_depreciation_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "accounting_number_sequences_organization_id_sequence_key_key" ON "accounting_number_sequences"("organization_id", "sequence_key");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_settings_organization_id_key" ON "accounting_settings"("organization_id");

-- CreateIndex
CREATE INDEX "fiscal_years_organization_id_is_current_idx" ON "fiscal_years"("organization_id", "is_current");

-- CreateIndex
CREATE UNIQUE INDEX "fiscal_years_organization_id_code_key" ON "fiscal_years"("organization_id", "code");

-- CreateIndex
CREATE INDEX "accounting_periods_organization_id_start_date_end_date_idx" ON "accounting_periods"("organization_id", "start_date", "end_date");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_periods_fiscal_year_id_period_code_key" ON "accounting_periods"("fiscal_year_id", "period_code");

-- CreateIndex
CREATE INDEX "account_groups_organization_id_nature_idx" ON "account_groups"("organization_id", "nature");

-- CreateIndex
CREATE UNIQUE INDEX "account_groups_organization_id_code_key" ON "account_groups"("organization_id", "code");

-- CreateIndex
CREATE INDEX "ledger_accounts_organization_id_nature_is_active_idx" ON "ledger_accounts"("organization_id", "nature", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_organization_id_code_key" ON "ledger_accounts"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_accounts_organization_id_system_code_key" ON "ledger_accounts"("organization_id", "system_code");

-- CreateIndex
CREATE UNIQUE INDEX "ledger_opening_balances_fiscal_year_id_ledger_account_id_key" ON "ledger_opening_balances"("fiscal_year_id", "ledger_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "cost_centres_organization_id_code_key" ON "cost_centres"("organization_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_vouchers_reversed_voucher_id_key" ON "accounting_vouchers"("reversed_voucher_id");

-- CreateIndex
CREATE INDEX "accounting_vouchers_organization_id_branch_id_voucher_date__idx" ON "accounting_vouchers"("organization_id", "branch_id", "voucher_date", "status");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_vouchers_organization_id_fiscal_year_id_voucher__key" ON "accounting_vouchers"("organization_id", "fiscal_year_id", "voucher_type", "voucher_number");

-- CreateIndex
CREATE INDEX "accounting_voucher_lines_voucher_id_idx" ON "accounting_voucher_lines"("voucher_id");

-- CreateIndex
CREATE INDEX "accounting_voucher_lines_organization_id_ledger_account_id_idx" ON "accounting_voucher_lines"("organization_id", "ledger_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_posting_references_voucher_id_key" ON "accounting_posting_references"("voucher_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_posting_references_organization_id_idempotency_k_key" ON "accounting_posting_references"("organization_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_posting_references_organization_id_source_module_key" ON "accounting_posting_references"("organization_id", "source_module", "source_record_id", "source_event");

-- CreateIndex
CREATE INDEX "gst_transactions_organization_id_direction_document_date_idx" ON "gst_transactions"("organization_id", "direction", "document_date");

-- CreateIndex
CREATE UNIQUE INDEX "gst_transactions_organization_id_source_module_source_recor_key" ON "gst_transactions"("organization_id", "source_module", "source_record_id", "direction");

-- CreateIndex
CREATE UNIQUE INDEX "bank_accounts_organization_id_account_number_key" ON "bank_accounts"("organization_id", "account_number");

-- CreateIndex
CREATE INDEX "bank_transactions_bank_account_id_transaction_date_idx" ON "bank_transactions"("bank_account_id", "transaction_date");

-- CreateIndex
CREATE UNIQUE INDEX "bank_reconciliation_lines_bank_transaction_id_key" ON "bank_reconciliation_lines"("bank_transaction_id");

-- CreateIndex
CREATE UNIQUE INDEX "fixed_asset_categories_organization_id_name_key" ON "fixed_asset_categories"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "fixed_assets_organization_id_asset_code_key" ON "fixed_assets"("organization_id", "asset_code");

-- CreateIndex
CREATE INDEX "asset_depreciation_entries_asset_id_depreciation_date_idx" ON "asset_depreciation_entries"("asset_id", "depreciation_date");

-- AddForeignKey
ALTER TABLE "accounting_number_sequences" ADD CONSTRAINT "accounting_number_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_settings" ADD CONSTRAINT "accounting_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fiscal_years" ADD CONSTRAINT "fiscal_years_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "fiscal_years"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_periods" ADD CONSTRAINT "accounting_periods_locked_by_id_fkey" FOREIGN KEY ("locked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_groups" ADD CONSTRAINT "account_groups_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "account_groups" ADD CONSTRAINT "account_groups_parent_group_id_fkey" FOREIGN KEY ("parent_group_id") REFERENCES "account_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "account_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_opening_balances" ADD CONSTRAINT "ledger_opening_balances_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_opening_balances" ADD CONSTRAINT "ledger_opening_balances_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "fiscal_years"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ledger_opening_balances" ADD CONSTRAINT "ledger_opening_balances_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_centres" ADD CONSTRAINT "cost_centres_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cost_centres" ADD CONSTRAINT "cost_centres_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_fiscal_year_id_fkey" FOREIGN KEY ("fiscal_year_id") REFERENCES "fiscal_years"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "accounting_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_reversed_voucher_id_fkey" FOREIGN KEY ("reversed_voucher_id") REFERENCES "accounting_vouchers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_vouchers" ADD CONSTRAINT "accounting_vouchers_posted_by_id_fkey" FOREIGN KEY ("posted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "accounting_vouchers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_cost_centre_id_fkey" FOREIGN KEY ("cost_centre_id") REFERENCES "cost_centres"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_posting_references" ADD CONSTRAINT "accounting_posting_references_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounting_posting_references" ADD CONSTRAINT "accounting_posting_references_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "accounting_vouchers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gst_transactions" ADD CONSTRAINT "gst_transactions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gst_transactions" ADD CONSTRAINT "gst_transactions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_accounts" ADD CONSTRAINT "bank_accounts_ledger_account_id_fkey" FOREIGN KEY ("ledger_account_id") REFERENCES "ledger_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transactions" ADD CONSTRAINT "bank_transactions_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_reconciliations" ADD CONSTRAINT "bank_reconciliations_bank_account_id_fkey" FOREIGN KEY ("bank_account_id") REFERENCES "bank_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_reconciliation_lines" ADD CONSTRAINT "bank_reconciliation_lines_reconciliation_id_fkey" FOREIGN KEY ("reconciliation_id") REFERENCES "bank_reconciliations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_reconciliation_lines" ADD CONSTRAINT "bank_reconciliation_lines_bank_transaction_id_fkey" FOREIGN KEY ("bank_transaction_id") REFERENCES "bank_transactions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_asset_categories" ADD CONSTRAINT "fixed_asset_categories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_assets" ADD CONSTRAINT "fixed_assets_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "fixed_asset_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_depreciation_entries" ADD CONSTRAINT "asset_depreciation_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asset_depreciation_entries" ADD CONSTRAINT "asset_depreciation_entries_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "fixed_assets"("id") ON DELETE CASCADE ON UPDATE CASCADE;



-- Module 10 CHECK constraints
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_debit_non_neg_chk" CHECK ("debit_amount" >= 0);
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_credit_non_neg_chk" CHECK ("credit_amount" >= 0);
ALTER TABLE "accounting_voucher_lines" ADD CONSTRAINT "accounting_voucher_lines_single_side_chk" CHECK (NOT ("debit_amount" > 0 AND "credit_amount" > 0));

-- Backfill ModuleActivation for 'accounting' on existing organizations
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", 'accounting', true, NOW(), NOW(), NOW()
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "module_activations" ma
  WHERE ma."organization_id" = o."id" AND ma."module_key" = 'accounting'
);

-- Backfill Module 10 permissions for existing OWNER, MANAGER, and ACCOUNTANT roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('accounting.read'),
    ('accounting.post'),
    ('accounting.approve'),
    ('accounting.export'),
    ('accounting.view_dashboard'),
    ('accounting.view_accounts'),
    ('accounting.create_accounts'),
    ('accounting.update_accounts'),
    ('accounting.deactivate_accounts'),
    ('accounting.view_vouchers'),
    ('accounting.create_vouchers'),
    ('accounting.update_draft_vouchers'),
    ('accounting.submit_vouchers'),
    ('accounting.approve_vouchers'),
    ('accounting.post_vouchers'),
    ('accounting.reverse_vouchers'),
    ('accounting.cancel_vouchers'),
    ('accounting.view_ledgers'),
    ('accounting.view_reports'),
    ('accounting.export_reports'),
    ('accounting.manage_gst'),
    ('accounting.view_gst'),
    ('accounting.manage_bank_accounts'),
    ('accounting.reconcile_bank'),
    ('accounting.manage_opening_balances'),
    ('accounting.manage_periods'),
    ('accounting.lock_periods'),
    ('accounting.reopen_periods'),
    ('accounting.manage_fixed_assets'),
    ('accounting.manage_cost_centres'),
    ('accounting.view_audit_logs')
) AS p("permission_key")
WHERE r."code" IN ('OWNER', 'MANAGER', 'ACCOUNTANT')
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );
