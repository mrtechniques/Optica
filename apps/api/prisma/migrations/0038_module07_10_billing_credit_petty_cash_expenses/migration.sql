-- Module 07 & Module 10 Enhancements: Billing, Credit Management, Petty Cash & Shop Expenses

-- 1. Customer credit control columns
ALTER TABLE "customers"
  ADD COLUMN IF NOT EXISTS "credit_limit" DECIMAL(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "credit_days" INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "credit_blocked" BOOLEAN NOT NULL DEFAULT false;

-- 2. Sale & SalesInvoice additional charges and credit override columns
ALTER TABLE "sales"
  ADD COLUMN IF NOT EXISTS "additional_charge_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "additional_charges_snapshot" JSONB,
  ADD COLUMN IF NOT EXISTS "credit_override_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "credit_override_reason" VARCHAR(500);

ALTER TABLE "sales_invoices"
  ADD COLUMN IF NOT EXISTS "additional_charge_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "additional_charges_snapshot" JSONB;

-- 3. SalePayment cash tendered/change and reversal columns
ALTER TABLE "sale_payments"
  ADD COLUMN IF NOT EXISTS "tendered_amount" DECIMAL(16,2),
  ADD COLUMN IF NOT EXISTS "change_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "reversed_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "reversed_by_id" UUID,
  ADD COLUMN IF NOT EXISTS "reversal_reason" VARCHAR(500);

-- 4. Petty Cash & Shop Expense enums
DO $$ BEGIN
  CREATE TYPE "PettyCashTxnType" AS ENUM ('OPENING', 'REPLENISHMENT', 'EXPENSE', 'SHORTAGE_ADJUSTMENT', 'EXCESS_ADJUSTMENT');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "ExpenseApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'PAID');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "ExpensePaymentMethod" AS ENUM ('CASH', 'BANK_TRANSFER', 'UPI', 'CARD', 'PETTY_CASH');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- 5. Petty Cash tables
CREATE TABLE IF NOT EXISTS "petty_cash_funds" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "name" VARCHAR(120) NOT NULL DEFAULT 'Branch Petty Cash',
  "ledger_account_id" UUID NOT NULL,
  "opening_balance" DECIMAL(16,2) NOT NULL DEFAULT 0,
  "current_balance" DECIMAL(16,2) NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "petty_cash_funds_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "petty_cash_funds_organization_id_branch_id_key" ON "petty_cash_funds"("organization_id", "branch_id");
CREATE INDEX IF NOT EXISTS "petty_cash_funds_organization_id_is_active_idx" ON "petty_cash_funds"("organization_id", "is_active");

CREATE TABLE IF NOT EXISTS "petty_cash_transactions" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "fund_id" UUID NOT NULL,
  "txn_type" "PettyCashTxnType" NOT NULL,
  "amount" DECIMAL(16,2) NOT NULL,
  "balance_after" DECIMAL(16,2) NOT NULL,
  "txn_date" DATE NOT NULL,
  "payee" VARCHAR(160),
  "category_name" VARCHAR(100),
  "expense_account_id" UUID,
  "source_account_id" UUID,
  "description" VARCHAR(500) NOT NULL,
  "notes" VARCHAR(500),
  "receipt_document_id" UUID,
  "voucher_id" UUID,
  "approval_status" "ExpenseApprovalStatus" NOT NULL DEFAULT 'APPROVED',
  "idempotency_key" VARCHAR(120),
  "created_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "petty_cash_transactions_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "petty_cash_transactions_fund_id_fkey" FOREIGN KEY ("fund_id") REFERENCES "petty_cash_funds"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "petty_cash_transactions_organization_id_idempotency_key_key" ON "petty_cash_transactions"("organization_id", "idempotency_key");
CREATE INDEX IF NOT EXISTS "petty_cash_transactions_organization_id_branch_id_txn_date_idx" ON "petty_cash_transactions"("organization_id", "branch_id", "txn_date");
CREATE INDEX IF NOT EXISTS "petty_cash_transactions_fund_id_created_at_idx" ON "petty_cash_transactions"("fund_id", "created_at");

CREATE TABLE IF NOT EXISTS "petty_cash_reconciliations" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "fund_id" UUID NOT NULL,
  "reconciliation_date" DATE NOT NULL,
  "system_balance" DECIMAL(16,2) NOT NULL,
  "physical_count" DECIMAL(16,2) NOT NULL,
  "difference_amount" DECIMAL(16,2) NOT NULL,
  "explanation" VARCHAR(500) NOT NULL,
  "voucher_id" UUID,
  "reconciled_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "petty_cash_reconciliations_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "petty_cash_reconciliations_fund_id_fkey" FOREIGN KEY ("fund_id") REFERENCES "petty_cash_funds"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "petty_cash_reconciliations_organization_id_branch_id_reconc_idx" ON "petty_cash_reconciliations"("organization_id", "branch_id", "reconciliation_date");

-- 6. Expense Categories & Shop Expenses tables
CREATE TABLE IF NOT EXISTS "expense_categories" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "code" VARCHAR(40) NOT NULL,
  "name" VARCHAR(120) NOT NULL,
  "ledger_account_id" UUID,
  "is_system_default" BOOLEAN NOT NULL DEFAULT false,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "expense_categories_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "expense_categories_organization_id_code_key" ON "expense_categories"("organization_id", "code");
CREATE INDEX IF NOT EXISTS "expense_categories_organization_id_is_active_idx" ON "expense_categories"("organization_id", "is_active");

CREATE TABLE IF NOT EXISTS "shop_expenses" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "branch_id" UUID NOT NULL,
  "expense_number" VARCHAR(40) NOT NULL,
  "category_id" UUID NOT NULL,
  "amount" DECIMAL(16,2) NOT NULL,
  "expense_date" DATE NOT NULL,
  "payee" VARCHAR(160) NOT NULL,
  "payment_method" "ExpensePaymentMethod" NOT NULL,
  "payment_account_id" UUID,
  "description" VARCHAR(500) NOT NULL,
  "reference_number" VARCHAR(120),
  "receipt_document_id" UUID,
  "notes" VARCHAR(500),
  "approval_status" "ExpenseApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "rejection_reason" VARCHAR(500),
  "voucher_id" UUID,
  "idempotency_key" VARCHAR(120),
  "created_by_id" UUID NOT NULL,
  "approved_by_id" UUID,
  "approved_at" TIMESTAMPTZ(6),
  "paid_by_id" UUID,
  "paid_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "shop_expenses_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "shop_expenses_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "expense_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "shop_expenses_organization_id_expense_number_key" ON "shop_expenses"("organization_id", "expense_number");
CREATE UNIQUE INDEX IF NOT EXISTS "shop_expenses_organization_id_idempotency_key_key" ON "shop_expenses"("organization_id", "idempotency_key");
CREATE INDEX IF NOT EXISTS "shop_expenses_organization_id_branch_id_expense_date_idx" ON "shop_expenses"("organization_id", "branch_id", "expense_date");
CREATE INDEX IF NOT EXISTS "shop_expenses_organization_id_approval_status_idx" ON "shop_expenses"("organization_id", "approval_status");
