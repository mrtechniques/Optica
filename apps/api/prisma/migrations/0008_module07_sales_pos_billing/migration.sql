-- CreateEnum
CREATE TYPE "SaleType" AS ENUM ('RETAIL', 'CLINIC_BILLED', 'QUOTATION_CONVERTED', 'EXCHANGE');

-- CreateEnum
CREATE TYPE "SaleStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'VOIDED');

-- CreateEnum
CREATE TYPE "SalePaymentStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID', 'REFUNDED', 'PARTIALLY_REFUNDED');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'CONVERTED');

-- CreateEnum
CREATE TYPE "InvoiceType" AS ENUM ('TAX_INVOICE', 'BILL_OF_SUPPLY', 'RETAIL_INVOICE', 'CREDIT_NOTE');

-- CreateEnum
CREATE TYPE "SalesInvoiceStatus" AS ENUM ('ISSUED', 'CANCELLED', 'VOIDED', 'CREDIT_NOTED');

-- CreateEnum
CREATE TYPE "SalePaymentMethod" AS ENUM ('CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentRecordStatus" AS ENUM ('RECORDED', 'CONFIRMED', 'FAILED', 'REVERSED');

-- CreateEnum
CREATE TYPE "SalesReturnStatus" AS ENUM ('DRAFT', 'APPROVED', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SalesReturnReason" AS ENUM ('CUSTOMER_CHANGED_MIND', 'DEFECTIVE', 'WRONG_ITEM', 'SIZE_FIT_ISSUE', 'EXCHANGE', 'OTHER');

-- CreateEnum
CREATE TYPE "SalesDiscountType" AS ENUM ('PERCENTAGE', 'FIXED_AMOUNT');

-- CreateTable
CREATE TABLE "sales_sequences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sequence_key" VARCHAR(120) NOT NULL,
    "prefix" VARCHAR(32) NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_quotations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "quotation_number" VARCHAR(40) NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "customer_id" UUID,
    "payer_customer_id" UUID,
    "wearer_customer_id" UUID,
    "ordering_customer_id" UUID,
    "buyer_state" VARCHAR(100),
    "buyer_gstin" VARCHAR(20),
    "is_gst_bill" BOOLEAN NOT NULL DEFAULT false,
    "is_inter_state" BOOLEAN NOT NULL DEFAULT false,
    "discount_type" "SalesDiscountType",
    "discount_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_reason" VARCHAR(255),
    "subtotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "round_off_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "valid_until" DATE,
    "notes" TEXT,
    "converted_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_quotations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_quotation_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "quotation_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "batch_id" UUID,
    "wearer_customer_id" UUID,
    "product_name_snapshot" VARCHAR(255) NOT NULL,
    "sku_snapshot" VARCHAR(80),
    "barcode_snapshot" VARCHAR(120),
    "hsn_code_snapshot" VARCHAR(20),
    "tax_category_snapshot" VARCHAR(40),
    "is_price_tax_inclusive" BOOLEAN NOT NULL DEFAULT true,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "original_unit_price" DECIMAL(14,2) NOT NULL,
    "is_price_overridden" BOOLEAN NOT NULL DEFAULT false,
    "discount_type" "SalesDiscountType",
    "discount_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_reason" VARCHAR(255),
    "gst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "cgst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "sgst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "igst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "cess_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_quotation_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_number" VARCHAR(40) NOT NULL,
    "sale_type" "SaleType" NOT NULL DEFAULT 'RETAIL',
    "status" "SaleStatus" NOT NULL DEFAULT 'DRAFT',
    "payment_status" "SalePaymentStatus" NOT NULL DEFAULT 'UNPAID',
    "quotation_id" UUID,
    "customer_id" UUID,
    "payer_customer_id" UUID,
    "wearer_customer_id" UUID,
    "ordering_customer_id" UUID,
    "walk_in_name" VARCHAR(200),
    "walk_in_phone" VARCHAR(30),
    "buyer_state" VARCHAR(100),
    "buyer_gstin" VARCHAR(20),
    "is_gst_bill" BOOLEAN NOT NULL DEFAULT false,
    "is_inter_state" BOOLEAN NOT NULL DEFAULT false,
    "allow_credit_sale" BOOLEAN NOT NULL DEFAULT false,
    "due_date" DATE,
    "discount_type" "SalesDiscountType",
    "discount_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_reason" VARCHAR(255),
    "discount_approved_by_id" UUID,
    "subtotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "round_off_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "paid_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "balance_due" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "refunded_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "idempotency_key" VARCHAR(120),
    "accounting_export_status" "AccountingExportStatus" NOT NULL DEFAULT 'NOT_EXPORTED',
    "accounting_reference_id" VARCHAR(120),
    "notes" TEXT,
    "void_reason" VARCHAR(500),
    "voided_at" TIMESTAMPTZ(6),
    "voided_by_id" UUID,
    "completed_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "batch_id" UUID,
    "wearer_customer_id" UUID,
    "product_name_snapshot" VARCHAR(255) NOT NULL,
    "sku_snapshot" VARCHAR(80),
    "barcode_snapshot" VARCHAR(120),
    "hsn_code_snapshot" VARCHAR(20),
    "tax_category_snapshot" VARCHAR(40),
    "is_price_tax_inclusive" BOOLEAN NOT NULL DEFAULT true,
    "quantity" DECIMAL(14,3) NOT NULL,
    "returned_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "original_unit_price" DECIMAL(14,2) NOT NULL,
    "is_price_overridden" BOOLEAN NOT NULL DEFAULT false,
    "discount_type" "SalesDiscountType",
    "discount_value" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "discount_reason" VARCHAR(255),
    "gst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "cgst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "sgst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "igst_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "cess_rate" DECIMAL(6,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_invoices" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID,
    "sales_return_id" UUID,
    "invoice_number" VARCHAR(50) NOT NULL,
    "financial_year" VARCHAR(16) NOT NULL,
    "invoice_type" "InvoiceType" NOT NULL,
    "status" "SalesInvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "issued_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seller_snapshot" JSONB NOT NULL,
    "buyer_snapshot" JSONB NOT NULL,
    "line_items_snapshot" JSONB NOT NULL,
    "hsn_summary_snapshot" JSONB,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "round_off_amount" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "is_gst_invoice" BOOLEAN NOT NULL DEFAULT false,
    "is_inter_state" BOOLEAN NOT NULL DEFAULT false,
    "void_reason" VARCHAR(500),
    "voided_at" TIMESTAMPTZ(6),
    "accounting_export_status" "AccountingExportStatus" NOT NULL DEFAULT 'NOT_EXPORTED',
    "accounting_reference_id" VARCHAR(120),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_payments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "payment_number" VARCHAR(40) NOT NULL,
    "customer_id" UUID,
    "payment_method" "SalePaymentMethod" NOT NULL,
    "status" "PaymentRecordStatus" NOT NULL DEFAULT 'RECORDED',
    "amount" DECIMAL(16,2) NOT NULL,
    "reference_number" VARCHAR(120),
    "is_gateway_confirmed" BOOLEAN NOT NULL DEFAULT false,
    "idempotency_key" VARCHAR(120),
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" VARCHAR(300),
    "recorded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sale_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "payment_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "allocated_amount" DECIMAL(16,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_returns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "return_number" VARCHAR(40) NOT NULL,
    "status" "SalesReturnStatus" NOT NULL DEFAULT 'DRAFT',
    "reason" "SalesReturnReason" NOT NULL,
    "reason_details" VARCHAR(500),
    "is_exchange" BOOLEAN NOT NULL DEFAULT false,
    "exchange_sale_id" UUID,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "total_return_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "refunded_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "accounting_export_status" "AccountingExportStatus" NOT NULL DEFAULT 'NOT_EXPORTED',
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sales_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales_return_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sales_return_id" UUID NOT NULL,
    "sale_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID,
    "batch_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "is_restockable" BOOLEAN NOT NULL DEFAULT true,
    "condition_note" VARCHAR(255),
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cess_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_refunds" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "sales_return_id" UUID,
    "refund_number" VARCHAR(40) NOT NULL,
    "payment_method" "SalePaymentMethod" NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "reference_number" VARCHAR(120),
    "notes" VARCHAR(300),
    "refunded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issued_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sale_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sales_sequences_organization_id_sequence_key_key" ON "sales_sequences"("organization_id", "sequence_key");

-- CreateIndex
CREATE INDEX "sales_quotations_organization_id_branch_id_status_idx" ON "sales_quotations"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "sales_quotations_organization_id_customer_id_idx" ON "sales_quotations"("organization_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quotations_organization_id_quotation_number_key" ON "sales_quotations"("organization_id", "quotation_number");

-- CreateIndex
CREATE INDEX "sales_quotation_items_quotation_id_idx" ON "sales_quotation_items"("quotation_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_quotation_id_key" ON "sales"("quotation_id");

-- CreateIndex
CREATE INDEX "sales_organization_id_branch_id_status_created_at_idx" ON "sales"("organization_id", "branch_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "sales_organization_id_customer_id_idx" ON "sales"("organization_id", "customer_id");

-- CreateIndex
CREATE INDEX "sales_organization_id_payment_status_idx" ON "sales"("organization_id", "payment_status");

-- CreateIndex
CREATE INDEX "sales_organization_id_accounting_export_status_idx" ON "sales"("organization_id", "accounting_export_status");

-- CreateIndex
CREATE UNIQUE INDEX "sales_organization_id_sale_number_key" ON "sales"("organization_id", "sale_number");

-- CreateIndex
CREATE UNIQUE INDEX "sales_organization_id_idempotency_key_key" ON "sales"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "sale_items_sale_id_idx" ON "sale_items"("sale_id");

-- CreateIndex
CREATE INDEX "sale_items_organization_id_product_id_idx" ON "sale_items"("organization_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_sales_return_id_key" ON "sales_invoices"("sales_return_id");

-- CreateIndex
CREATE INDEX "sales_invoices_organization_id_branch_id_issued_at_idx" ON "sales_invoices"("organization_id", "branch_id", "issued_at");

-- CreateIndex
CREATE INDEX "sales_invoices_sale_id_idx" ON "sales_invoices"("sale_id");

-- CreateIndex
CREATE INDEX "sales_invoices_organization_id_accounting_export_status_idx" ON "sales_invoices"("organization_id", "accounting_export_status");

-- CreateIndex
CREATE UNIQUE INDEX "sales_invoices_organization_id_financial_year_invoice_numbe_key" ON "sales_invoices"("organization_id", "financial_year", "invoice_number");

-- CreateIndex
CREATE INDEX "sale_payments_organization_id_branch_id_paid_at_idx" ON "sale_payments"("organization_id", "branch_id", "paid_at");

-- CreateIndex
CREATE UNIQUE INDEX "sale_payments_organization_id_payment_number_key" ON "sale_payments"("organization_id", "payment_number");

-- CreateIndex
CREATE UNIQUE INDEX "sale_payments_organization_id_idempotency_key_key" ON "sale_payments"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "payment_allocations_sale_id_idx" ON "payment_allocations"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_allocations_payment_id_sale_id_key" ON "payment_allocations"("payment_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_exchange_sale_id_key" ON "sales_returns"("exchange_sale_id");

-- CreateIndex
CREATE INDEX "sales_returns_organization_id_branch_id_status_idx" ON "sales_returns"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "sales_returns_sale_id_idx" ON "sales_returns"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sales_returns_organization_id_return_number_key" ON "sales_returns"("organization_id", "return_number");

-- CreateIndex
CREATE INDEX "sales_return_items_sales_return_id_idx" ON "sales_return_items"("sales_return_id");

-- CreateIndex
CREATE INDEX "sale_refunds_sale_id_idx" ON "sale_refunds"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_refunds_organization_id_refund_number_key" ON "sale_refunds"("organization_id", "refund_number");

-- AddForeignKey
ALTER TABLE "sales_sequences" ADD CONSTRAINT "sales_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_payer_customer_id_fkey" FOREIGN KEY ("payer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_wearer_customer_id_fkey" FOREIGN KEY ("wearer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_ordering_customer_id_fkey" FOREIGN KEY ("ordering_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotations" ADD CONSTRAINT "sales_quotations_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "sales_quotations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_wearer_customer_id_fkey" FOREIGN KEY ("wearer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "sales_quotations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_payer_customer_id_fkey" FOREIGN KEY ("payer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_wearer_customer_id_fkey" FOREIGN KEY ("wearer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_ordering_customer_id_fkey" FOREIGN KEY ("ordering_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_discount_approved_by_id_fkey" FOREIGN KEY ("discount_approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_wearer_customer_id_fkey" FOREIGN KEY ("wearer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_sales_return_id_fkey" FOREIGN KEY ("sales_return_id") REFERENCES "sales_returns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_invoices" ADD CONSTRAINT "sales_invoices_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "sale_payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_exchange_sale_id_fkey" FOREIGN KEY ("exchange_sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_returns" ADD CONSTRAINT "sales_returns_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_sales_return_id_fkey" FOREIGN KEY ("sales_return_id") REFERENCES "sales_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_sale_item_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_refunds" ADD CONSTRAINT "sale_refunds_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_refunds" ADD CONSTRAINT "sale_refunds_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_refunds" ADD CONSTRAINT "sale_refunds_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_refunds" ADD CONSTRAINT "sale_refunds_sales_return_id_fkey" FOREIGN KEY ("sales_return_id") REFERENCES "sales_returns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_refunds" ADD CONSTRAINT "sale_refunds_issued_by_id_fkey" FOREIGN KEY ("issued_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Module 07 CHECK constraints
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_quantity_gt_zero_chk" CHECK ("quantity" > 0);
ALTER TABLE "sales_quotation_items" ADD CONSTRAINT "sales_quotation_items_unit_price_gte_zero_chk" CHECK ("unit_price" >= 0);
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_quantity_gt_zero_chk" CHECK ("quantity" > 0);
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_returned_qty_bounds_chk" CHECK ("returned_quantity" >= 0 AND "returned_quantity" <= "quantity");
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_unit_price_gte_zero_chk" CHECK ("unit_price" >= 0);
ALTER TABLE "sales" ADD CONSTRAINT "sales_grand_total_gte_zero_chk" CHECK ("grand_total" >= 0);
ALTER TABLE "sales" ADD CONSTRAINT "sales_paid_amount_gte_zero_chk" CHECK ("paid_amount" >= 0);
ALTER TABLE "sale_payments" ADD CONSTRAINT "sale_payments_amount_gt_zero_chk" CHECK ("amount" > 0);
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_amount_gt_zero_chk" CHECK ("allocated_amount" > 0);
ALTER TABLE "sales_return_items" ADD CONSTRAINT "sales_return_items_quantity_gt_zero_chk" CHECK ("quantity" > 0);
ALTER TABLE "sale_refunds" ADD CONSTRAINT "sale_refunds_amount_gt_zero_chk" CHECK ("amount" > 0);

-- Backfill ModuleActivation for 'sales' on existing organizations
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", 'sales', true, NOW(), NOW(), NOW()
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "module_activations" ma
  WHERE ma."organization_id" = o."id" AND ma."module_key" = 'sales'
);

-- Backfill Module 07 granular permissions for existing OWNER and MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('sales.read'),
    ('sales.write'),
    ('sales.discount'),
    ('sales.cancel'),
    ('sales.refund'),
    ('sales.quotation_create'),
    ('sales.quotation_convert'),
    ('sales.create'),
    ('sales.checkout'),
    ('sales.apply_discount'),
    ('sales.apply_high_discount'),
    ('sales.override_price'),
    ('sales.collect_payment'),
    ('sales.issue_credit'),
    ('sales.void'),
    ('sales.return_create'),
    ('sales.return_approve'),
    ('sales.refund_issue'),
    ('sales.invoice_view'),
    ('sales.invoice_print'),
    ('sales.reports_view'),
    ('sales.export')
) AS p("permission_key")
WHERE r."code" IN ('OWNER', 'MANAGER')
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );

-- Backfill Module 07 cashier permissions for existing CASHIER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('sales.quotation_create'),
    ('sales.quotation_convert'),
    ('sales.create'),
    ('sales.checkout'),
    ('sales.apply_discount'),
    ('sales.collect_payment'),
    ('sales.return_create'),
    ('sales.invoice_view'),
    ('sales.invoice_print')
) AS p("permission_key")
WHERE r."code" = 'CASHIER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );
