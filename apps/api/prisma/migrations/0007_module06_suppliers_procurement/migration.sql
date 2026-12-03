-- CreateEnum
CREATE TYPE "SupplierType" AS ENUM ('MANUFACTURER', 'DISTRIBUTOR', 'WHOLESALER', 'IMPORTER', 'SERVICE_PROVIDER', 'OTHER');

-- CreateEnum
CREATE TYPE "SupplierStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BLOCKED');

-- CreateEnum
CREATE TYPE "SupplierAddressType" AS ENUM ('REGISTERED', 'BILLING', 'SHIPPING', 'WAREHOUSE', 'OTHER');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'REJECTED', 'CANCELLED', 'CLOSED');

-- CreateEnum
CREATE TYPE "PurchaseOrderApprovalAction" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED', 'REOPENED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GrnStatus" AS ENUM ('DRAFT', 'PENDING_INSPECTION', 'ACCEPTED', 'PARTIALLY_ACCEPTED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseReturnStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'DISPATCHED', 'CONFIRMED_BY_SUPPLIER', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseReturnCondition" AS ENUM ('DAMAGED', 'DEFECTIVE', 'WRONG_ITEM', 'EXCESS_QUANTITY', 'EXPIRED', 'OTHER');

-- CreateEnum
CREATE TYPE "SupplierInvoiceStatus" AS ENUM ('RECORDED', 'VERIFIED', 'DISPUTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AccountingExportStatus" AS ENUM ('NOT_EXPORTED', 'READY_FOR_POSTING', 'POSTED');

-- AlterEnum
ALTER TYPE "MovementType" ADD VALUE 'PURCHASE_RETURN';

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "allow_po_self_approval" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_code" VARCHAR(60) NOT NULL,
    "supplier_name" VARCHAR(200) NOT NULL,
    "legal_name" VARCHAR(250),
    "display_name" VARCHAR(200),
    "supplier_type" "SupplierType" NOT NULL DEFAULT 'DISTRIBUTOR',
    "primary_contact_name" VARCHAR(160),
    "email" VARCHAR(320),
    "phone" VARCHAR(30),
    "alternate_phone" VARCHAR(30),
    "website" VARCHAR(255),
    "gstin" VARCHAR(20),
    "pan" VARCHAR(20),
    "business_registration_number" VARCHAR(100),
    "billing_address" VARCHAR(500),
    "shipping_address" VARCHAR(500),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "state_code" VARCHAR(4),
    "pincode" VARCHAR(20),
    "country" VARCHAR(80) NOT NULL DEFAULT 'India',
    "payment_terms_days" INTEGER NOT NULL DEFAULT 30,
    "credit_limit" DECIMAL(16,2),
    "opening_balance" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "SupplierStatus" NOT NULL DEFAULT 'ACTIVE',
    "blocked_reason" VARCHAR(500),
    "blocked_at" TIMESTAMPTZ(6),
    "blocked_by_id" UUID,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_contacts" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "designation" VARCHAR(120),
    "email" VARCHAR(320),
    "phone" VARCHAR(30),
    "alternate_phone" VARCHAR(30),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_addresses" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "address_type" "SupplierAddressType" NOT NULL DEFAULT 'BILLING',
    "address_line1" VARCHAR(255) NOT NULL,
    "address_line2" VARCHAR(255),
    "city" VARCHAR(100) NOT NULL,
    "district" VARCHAR(100),
    "state" VARCHAR(100) NOT NULL,
    "state_code" VARCHAR(4),
    "pincode" VARCHAR(20) NOT NULL,
    "country" VARCHAR(80) NOT NULL DEFAULT 'India',
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_product_mappings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_variant_id" UUID,
    "supplier_product_code" VARCHAR(100) NOT NULL,
    "supplier_product_name" VARCHAR(240),
    "supplier_barcode" VARCHAR(100),
    "purchase_unit" "InventoryUnit" NOT NULL DEFAULT 'PIECE',
    "unit_conversion_factor" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "minimum_order_quantity" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "last_purchase_price" DECIMAL(14,2),
    "standard_purchase_price" DECIMAL(14,2),
    "lead_time_days" INTEGER,
    "is_preferred" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_product_mappings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "document_type" VARCHAR(80) NOT NULL,
    "document_reference" VARCHAR(200) NOT NULL,
    "external_url" VARCHAR(500),
    "notes" VARCHAR(500),
    "uploaded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_order_number" VARCHAR(60) NOT NULL,
    "order_date" DATE NOT NULL,
    "expected_delivery_date" DATE,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "subtotal" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "shipping_charges" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "other_charges" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "internal_notes" TEXT,
    "payment_terms" VARCHAR(255),
    "delivery_address" VARCHAR(500),
    "billing_address" VARCHAR(500),
    "revision_number" INTEGER NOT NULL DEFAULT 1,
    "requested_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "rejected_by_id" UUID,
    "rejected_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(500),
    "closed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_variant_id" UUID NOT NULL,
    "supplier_product_mapping_id" UUID,
    "description" VARCHAR(300),
    "hsn_code" VARCHAR(20),
    "ordered_quantity" DECIMAL(14,3) NOT NULL,
    "received_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "cancelled_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit" "InventoryUnit" NOT NULL DEFAULT 'PIECE',
    "unit_conversion_factor" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(14,2) NOT NULL,
    "discount_percentage" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxable_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_rate" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "line_total" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "expected_delivery_date" DATE,
    "notes" VARCHAR(500),

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_approval_history" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "action" "PurchaseOrderApprovalAction" NOT NULL,
    "previous_status" "PurchaseOrderStatus" NOT NULL,
    "new_status" "PurchaseOrderStatus" NOT NULL,
    "performed_by_id" UUID,
    "remarks" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_order_approval_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_received_notes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "grn_number" VARCHAR(60) NOT NULL,
    "received_date" DATE NOT NULL,
    "supplier_delivery_note_number" VARCHAR(120),
    "supplier_invoice_reference" VARCHAR(120),
    "status" "GrnStatus" NOT NULL DEFAULT 'DRAFT',
    "idempotency_key" VARCHAR(120),
    "received_by_id" UUID,
    "inspected_by_id" UUID,
    "accepted_by_id" UUID,
    "accepted_at" TIMESTAMPTZ(6),
    "rejected_by_id" UUID,
    "rejected_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(500),
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "goods_received_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goods_received_note_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "grn_id" UUID NOT NULL,
    "purchase_order_item_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_variant_id" UUID NOT NULL,
    "inventory_batch_id" UUID,
    "ordered_quantity" DECIMAL(14,3) NOT NULL,
    "previously_received_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "received_quantity" DECIMAL(14,3) NOT NULL,
    "accepted_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "rejected_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "damaged_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit" "InventoryUnit" NOT NULL DEFAULT 'PIECE',
    "unit_conversion_factor" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "batch_number" VARCHAR(80),
    "manufacture_date" DATE,
    "expiry_date" DATE,
    "purchase_unit_cost" DECIMAL(14,2) NOT NULL,
    "rejection_reason" VARCHAR(500),
    "remarks" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "goods_received_note_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_order_id" UUID,
    "grn_id" UUID,
    "return_number" VARCHAR(60) NOT NULL,
    "return_date" DATE NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "PurchaseReturnStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "total_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "dispatched_by_id" UUID,
    "dispatched_at" TIMESTAMPTZ(6),
    "confirmed_at" TIMESTAMPTZ(6),
    "rejected_at" TIMESTAMPTZ(6),
    "rejection_reason" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "purchase_returns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_return_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "purchase_return_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_variant_id" UUID NOT NULL,
    "inventory_batch_id" UUID,
    "quantity" DECIMAL(14,3) NOT NULL,
    "unit" "InventoryUnit" NOT NULL DEFAULT 'PIECE',
    "unit_conversion_factor" DECIMAL(14,4) NOT NULL DEFAULT 1,
    "unit_cost" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "condition" "PurchaseReturnCondition" NOT NULL DEFAULT 'DEFECTIVE',
    "notes" VARCHAR(500),

    CONSTRAINT "purchase_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_invoices" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "purchase_order_id" UUID,
    "grn_id" UUID,
    "supplier_invoice_number" VARCHAR(100) NOT NULL,
    "invoice_date" DATE NOT NULL,
    "due_date" DATE,
    "taxable_amount" DECIMAL(16,2) NOT NULL,
    "tax_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "cgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "sgst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "igst_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(16,2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'INR',
    "status" "SupplierInvoiceStatus" NOT NULL DEFAULT 'RECORDED',
    "accounting_export_status" "AccountingExportStatus" NOT NULL DEFAULT 'NOT_EXPORTED',
    "accounting_reference_id" VARCHAR(120),
    "document_reference" VARCHAR(255),
    "hsn_summary" JSONB,
    "notes" TEXT,
    "dispute_reason" VARCHAR(500),
    "created_by_id" UUID,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "disputed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "suppliers_organization_id_status_idx" ON "suppliers"("organization_id", "status");

-- CreateIndex
CREATE INDEX "suppliers_organization_id_supplier_type_idx" ON "suppliers"("organization_id", "supplier_type");

-- CreateIndex
CREATE INDEX "suppliers_organization_id_gstin_idx" ON "suppliers"("organization_id", "gstin");

-- CreateIndex
CREATE INDEX "suppliers_organization_id_supplier_name_idx" ON "suppliers"("organization_id", "supplier_name");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_organization_id_supplier_code_key" ON "suppliers"("organization_id", "supplier_code");

-- CreateIndex
CREATE INDEX "supplier_contacts_organization_id_supplier_id_idx" ON "supplier_contacts"("organization_id", "supplier_id");

-- CreateIndex
CREATE INDEX "supplier_addresses_organization_id_supplier_id_idx" ON "supplier_addresses"("organization_id", "supplier_id");

-- CreateIndex
CREATE INDEX "supplier_product_mappings_organization_id_supplier_id_idx" ON "supplier_product_mappings"("organization_id", "supplier_id");

-- CreateIndex
CREATE INDEX "supplier_product_mappings_organization_id_product_id_produc_idx" ON "supplier_product_mappings"("organization_id", "product_id", "product_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_product_mappings_supplier_id_product_variant_id_key" ON "supplier_product_mappings"("supplier_id", "product_variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_product_mappings_supplier_id_supplier_product_code_key" ON "supplier_product_mappings"("supplier_id", "supplier_product_code");

-- CreateIndex
CREATE INDEX "supplier_documents_organization_id_supplier_id_idx" ON "supplier_documents"("organization_id", "supplier_id");

-- CreateIndex
CREATE INDEX "purchase_orders_organization_id_branch_id_status_idx" ON "purchase_orders"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "purchase_orders_organization_id_supplier_id_order_date_idx" ON "purchase_orders"("organization_id", "supplier_id", "order_date");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_organization_id_purchase_order_number_key" ON "purchase_orders"("organization_id", "purchase_order_number");

-- CreateIndex
CREATE INDEX "purchase_order_items_organization_id_purchase_order_id_idx" ON "purchase_order_items"("organization_id", "purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_order_items_organization_id_product_variant_id_idx" ON "purchase_order_items"("organization_id", "product_variant_id");

-- CreateIndex
CREATE INDEX "purchase_order_approval_history_organization_id_purchase_or_idx" ON "purchase_order_approval_history"("organization_id", "purchase_order_id", "created_at");

-- CreateIndex
CREATE INDEX "goods_received_notes_organization_id_branch_id_status_idx" ON "goods_received_notes"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "goods_received_notes_organization_id_purchase_order_id_idx" ON "goods_received_notes"("organization_id", "purchase_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "goods_received_notes_organization_id_grn_number_key" ON "goods_received_notes"("organization_id", "grn_number");

-- CreateIndex
CREATE UNIQUE INDEX "goods_received_notes_organization_id_idempotency_key_key" ON "goods_received_notes"("organization_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "goods_received_note_items_organization_id_grn_id_idx" ON "goods_received_note_items"("organization_id", "grn_id");

-- CreateIndex
CREATE INDEX "goods_received_note_items_organization_id_purchase_order_it_idx" ON "goods_received_note_items"("organization_id", "purchase_order_item_id");

-- CreateIndex
CREATE INDEX "purchase_returns_organization_id_branch_id_status_idx" ON "purchase_returns"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "purchase_returns_organization_id_supplier_id_idx" ON "purchase_returns"("organization_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_organization_id_return_number_key" ON "purchase_returns"("organization_id", "return_number");

-- CreateIndex
CREATE INDEX "purchase_return_items_organization_id_purchase_return_id_idx" ON "purchase_return_items"("organization_id", "purchase_return_id");

-- CreateIndex
CREATE INDEX "supplier_invoices_organization_id_branch_id_status_idx" ON "supplier_invoices"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "supplier_invoices_organization_id_accounting_export_status_idx" ON "supplier_invoices"("organization_id", "accounting_export_status");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoices_organization_id_supplier_id_supplier_invo_key" ON "supplier_invoices"("organization_id", "supplier_id", "supplier_invoice_number");

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_contacts" ADD CONSTRAINT "supplier_contacts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_contacts" ADD CONSTRAINT "supplier_contacts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_addresses" ADD CONSTRAINT "supplier_addresses_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_addresses" ADD CONSTRAINT "supplier_addresses_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_product_mappings" ADD CONSTRAINT "supplier_product_mappings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_product_mappings" ADD CONSTRAINT "supplier_product_mappings_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_product_mappings" ADD CONSTRAINT "supplier_product_mappings_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_product_mappings" ADD CONSTRAINT "supplier_product_mappings_product_variant_id_fkey" FOREIGN KEY ("product_variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_documents" ADD CONSTRAINT "supplier_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_documents" ADD CONSTRAINT "supplier_documents_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_rejected_by_id_fkey" FOREIGN KEY ("rejected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_product_variant_id_fkey" FOREIGN KEY ("product_variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_supplier_product_mapping_id_fkey" FOREIGN KEY ("supplier_product_mapping_id") REFERENCES "supplier_product_mappings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_approval_history" ADD CONSTRAINT "purchase_order_approval_history_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_approval_history" ADD CONSTRAINT "purchase_order_approval_history_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_approval_history" ADD CONSTRAINT "purchase_order_approval_history_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_inspected_by_id_fkey" FOREIGN KEY ("inspected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_notes" ADD CONSTRAINT "goods_received_notes_accepted_by_id_fkey" FOREIGN KEY ("accepted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_note_items" ADD CONSTRAINT "goods_received_note_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_note_items" ADD CONSTRAINT "goods_received_note_items_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "goods_received_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_note_items" ADD CONSTRAINT "goods_received_note_items_purchase_order_item_id_fkey" FOREIGN KEY ("purchase_order_item_id") REFERENCES "purchase_order_items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_note_items" ADD CONSTRAINT "goods_received_note_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_note_items" ADD CONSTRAINT "goods_received_note_items_product_variant_id_fkey" FOREIGN KEY ("product_variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goods_received_note_items" ADD CONSTRAINT "goods_received_note_items_inventory_batch_id_fkey" FOREIGN KEY ("inventory_batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "goods_received_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_returns" ADD CONSTRAINT "purchase_returns_dispatched_by_id_fkey" FOREIGN KEY ("dispatched_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_purchase_return_id_fkey" FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_product_variant_id_fkey" FOREIGN KEY ("product_variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_return_items" ADD CONSTRAINT "purchase_return_items_inventory_batch_id_fkey" FOREIGN KEY ("inventory_batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_grn_id_fkey" FOREIGN KEY ("grn_id") REFERENCES "goods_received_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_invoices" ADD CONSTRAINT "supplier_invoices_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Partial unique indexes guaranteeing single primary contact, single default address, and single product-level mapping
CREATE UNIQUE INDEX "supplier_contacts_one_primary_per_supplier_idx"
  ON "supplier_contacts"("supplier_id")
  WHERE "is_primary" = true;

CREATE UNIQUE INDEX "supplier_addresses_one_default_per_supplier_idx"
  ON "supplier_addresses"("supplier_id")
  WHERE "is_default" = true;

CREATE UNIQUE INDEX "supplier_product_mappings_one_product_level_idx"
  ON "supplier_product_mappings"("supplier_id", "product_id")
  WHERE "product_variant_id" IS NULL;

-- Non-negative & validity CHECK constraints for procurement transactions
ALTER TABLE "supplier_product_mappings"
  ADD CONSTRAINT "supplier_product_mappings_positive_conversion" CHECK ("unit_conversion_factor" > 0),
  ADD CONSTRAINT "supplier_product_mappings_positive_moq" CHECK ("minimum_order_quantity" > 0);

ALTER TABLE "purchase_order_items"
  ADD CONSTRAINT "purchase_order_items_positive_ordered_qty" CHECK ("ordered_quantity" > 0),
  ADD CONSTRAINT "purchase_order_items_non_negative_received_qty" CHECK ("received_quantity" >= 0),
  ADD CONSTRAINT "purchase_order_items_non_negative_cancelled_qty" CHECK ("cancelled_quantity" >= 0),
  ADD CONSTRAINT "purchase_order_items_positive_conversion" CHECK ("unit_conversion_factor" > 0),
  ADD CONSTRAINT "purchase_order_items_non_negative_unit_price" CHECK ("unit_price" >= 0);

ALTER TABLE "goods_received_note_items"
  ADD CONSTRAINT "grn_items_non_negative_quantities" CHECK (
    "received_quantity" >= 0
    AND "accepted_quantity" >= 0
    AND "rejected_quantity" >= 0
    AND "damaged_quantity" >= 0
    AND ("accepted_quantity" + "rejected_quantity" + "damaged_quantity") <= "received_quantity"
  ),
  ADD CONSTRAINT "grn_items_positive_conversion" CHECK ("unit_conversion_factor" > 0),
  ADD CONSTRAINT "grn_items_non_negative_cost" CHECK ("purchase_unit_cost" >= 0);

ALTER TABLE "purchase_return_items"
  ADD CONSTRAINT "purchase_return_items_positive_qty" CHECK ("quantity" > 0),
  ADD CONSTRAINT "purchase_return_items_positive_conversion" CHECK ("unit_conversion_factor" > 0),
  ADD CONSTRAINT "purchase_return_items_non_negative_cost" CHECK ("unit_cost" >= 0);

ALTER TABLE "supplier_invoices"
  ADD CONSTRAINT "supplier_invoices_non_negative_totals" CHECK (
    "taxable_amount" >= 0
    AND "tax_amount" >= 0
    AND "discount_amount" >= 0
    AND "grand_total" >= 0
  );

-- Backfill 'suppliers' and 'purchases' module activations for existing organizations
INSERT INTO "module_activations" (
  "id",
  "organization_id",
  "module_key",
  "is_enabled",
  "enabled_at",
  "created_at",
  "updated_at"
)
SELECT
  gen_random_uuid(),
  o."id",
  m."module_key",
  true,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "organizations" o
CROSS JOIN (
  VALUES ('suppliers'), ('purchases')
) AS m("module_key")
WHERE o."deleted_at" IS NULL
ON CONFLICT ("organization_id", "module_key") DO NOTHING;

-- Backfill granular supplier & procurement permissions for existing system OWNER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT
  gen_random_uuid(),
  r."id",
  p."permission_key",
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('suppliers.view'),
    ('suppliers.create'),
    ('suppliers.update'),
    ('suppliers.activate'),
    ('suppliers.block'),
    ('suppliers.delete'),
    ('suppliers.manage_contacts'),
    ('suppliers.manage_addresses'),
    ('suppliers.manage_products'),
    ('procurement.view'),
    ('procurement.create_po'),
    ('procurement.update_po'),
    ('procurement.submit_po'),
    ('procurement.approve_po'),
    ('procurement.reject_po'),
    ('procurement.cancel_po'),
    ('procurement.view_purchase_history'),
    ('procurement.create_grn'),
    ('procurement.inspect_grn'),
    ('procurement.accept_grn'),
    ('procurement.reject_grn'),
    ('procurement.create_return'),
    ('procurement.approve_return'),
    ('procurement.dispatch_return'),
    ('procurement.manage_supplier_invoices'),
    ('procurement.export')
) AS p("permission_key")
WHERE r."is_system" = true AND r."code" = 'OWNER'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

-- Backfill operational supplier & procurement permissions for existing system MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT
  gen_random_uuid(),
  r."id",
  p."permission_key",
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('suppliers.view'),
    ('suppliers.create'),
    ('suppliers.update'),
    ('suppliers.activate'),
    ('suppliers.manage_contacts'),
    ('suppliers.manage_addresses'),
    ('suppliers.manage_products'),
    ('procurement.view'),
    ('procurement.create_po'),
    ('procurement.update_po'),
    ('procurement.submit_po'),
    ('procurement.approve_po'),
    ('procurement.reject_po'),
    ('procurement.cancel_po'),
    ('procurement.view_purchase_history'),
    ('procurement.create_grn'),
    ('procurement.inspect_grn'),
    ('procurement.accept_grn'),
    ('procurement.reject_grn'),
    ('procurement.create_return'),
    ('procurement.approve_return'),
    ('procurement.dispatch_return'),
    ('procurement.manage_supplier_invoices'),
    ('procurement.export'),
    ('purchases.read'),
    ('purchases.write')
) AS p("permission_key")
WHERE r."is_system" = true AND r."code" = 'MANAGER'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;
