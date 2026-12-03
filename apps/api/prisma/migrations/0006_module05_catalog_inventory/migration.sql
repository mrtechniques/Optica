-- CreateEnum
CREATE TYPE "ProductType" AS ENUM ('SPECTACLE_FRAME', 'OPHTHALMIC_LENS', 'CONTACT_LENS', 'SUNGLASSES', 'READING_GLASSES', 'ACCESSORY', 'OPTICAL_CARE', 'OTHER');

-- CreateEnum
CREATE TYPE "InventoryUnit" AS ENUM ('PIECE', 'PAIR', 'BOX', 'BOTTLE', 'PACK', 'UNIT');

-- CreateEnum
CREATE TYPE "TaxCategory" AS ENUM ('TAXABLE_GST', 'EXEMPT', 'ZERO_RATED', 'NON_GST');

-- CreateEnum
CREATE TYPE "MovementType" AS ENUM ('OPENING_STOCK', 'PURCHASE_RECEIPT', 'SALE', 'SALE_RETURN', 'STOCK_ADJUSTMENT', 'TRANSFER_OUT', 'TRANSFER_IN', 'DAMAGE', 'EXPIRY', 'WRITE_OFF');

-- CreateEnum
CREATE TYPE "AdjustmentType" AS ENUM ('INCREASE', 'DECREASE', 'DAMAGE', 'EXPIRY', 'CORRECTION', 'OPENING_STOCK');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'DISPATCHED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'DEPLETED');

-- CreateEnum
CREATE TYPE "ProductImportStatus" AS ENUM ('PREVIEW', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');

-- CreateTable
CREATE TABLE "catalog_sequences" (
    "organization_id" UUID NOT NULL,
    "seq_key" VARCHAR(40) NOT NULL,
    "prefix" VARCHAR(16) NOT NULL,
    "next_number" INTEGER NOT NULL DEFAULT 1,
    "padding" INTEGER NOT NULL DEFAULT 6,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "catalog_sequences_pkey" PRIMARY KEY ("organization_id","seq_key")
);

-- CreateTable
CREATE TABLE "product_categories" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" VARCHAR(500),
    "parent_id" UUID,
    "product_type" "ProductType",
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "manufacturers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "website" VARCHAR(255),
    "contact_email" VARCHAR(320),
    "country_of_origin" VARCHAR(80),
    "description" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "manufacturers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "brands" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "manufacturer_id" UUID,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "website" VARCHAR(255),
    "description" VARCHAR(500),
    "logo_url" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "product_code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(240) NOT NULL,
    "product_type" "ProductType" NOT NULL,
    "category_id" UUID,
    "subcategory_id" UUID,
    "brand_id" UUID,
    "manufacturer_id" UUID,
    "model_name" VARCHAR(160),
    "model_number" VARCHAR(100),
    "description" TEXT,
    "image_url" VARCHAR(500),
    "inventory_unit" "InventoryUnit" NOT NULL DEFAULT 'PIECE',
    "requires_batch_tracking" BOOLEAN NOT NULL DEFAULT false,
    "requires_expiry_tracking" BOOLEAN NOT NULL DEFAULT false,
    "hsn_code" VARCHAR(20),
    "gst_rate" DECIMAL(5,2),
    "tax_category" "TaxCategory" NOT NULL DEFAULT 'TAXABLE_GST',
    "is_price_tax_inclusive" BOOLEAN NOT NULL DEFAULT true,
    "is_discount_eligible" BOOLEAN NOT NULL DEFAULT true,
    "country_of_origin" VARCHAR(80),
    "warranty_months" INTEGER,
    "warranty_terms" VARCHAR(500),
    "specifications" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_attribute_values" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "attribute_key" VARCHAR(80) NOT NULL,
    "attribute_label" VARCHAR(120) NOT NULL,
    "attribute_value" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_attribute_values_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_variants" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "barcode" VARCHAR(100),
    "variant_name" VARCHAR(240) NOT NULL,
    "attributes" JSONB NOT NULL,
    "purchase_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "selling_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "retail_price" DECIMAL(14,2),
    "wholesale_price" DECIMAL(14,2),
    "mrp" DECIMAL(14,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_product_prices" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "selling_price" DECIMAL(14,2) NOT NULL,
    "mrp" DECIMAL(14,2),
    "effective_from" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branch_product_prices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_inventories" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "quantity_on_hand" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reserved_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "available_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "average_unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_valuation" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "minimum_stock" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "reorder_level" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "maximum_stock" DECIMAL(14,3),
    "last_movement_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "branch_inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_batches" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "batch_number" VARCHAR(80) NOT NULL,
    "manufacturer_batch_ref" VARCHAR(120),
    "manufacturing_date" DATE,
    "expiry_date" DATE,
    "quantity_received" DECIMAL(14,3) NOT NULL,
    "quantity_available" DECIMAL(14,3) NOT NULL,
    "purchase_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" "BatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "inventory_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_movements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "batch_id" UUID,
    "movement_type" "MovementType" NOT NULL,
    "quantity_change" DECIMAL(14,3) NOT NULL,
    "quantity_before" DECIMAL(14,3) NOT NULL,
    "quantity_after" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_cost" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "reference_type" VARCHAR(80),
    "reference_id" VARCHAR(120),
    "reference_number" VARCHAR(80),
    "reason" VARCHAR(255) NOT NULL,
    "notes" VARCHAR(1000),
    "performed_by_id" UUID,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "batch_id" UUID,
    "adjustment_type" "AdjustmentType" NOT NULL,
    "previous_quantity" DECIMAL(14,3) NOT NULL,
    "adjusted_quantity" DECIMAL(14,3) NOT NULL,
    "difference" DECIMAL(14,3) NOT NULL,
    "unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reason" VARCHAR(255) NOT NULL,
    "notes" VARCHAR(1000),
    "performed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_adjustments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfers" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "transfer_number" VARCHAR(60) NOT NULL,
    "source_branch_id" UUID NOT NULL,
    "destination_branch_id" UUID NOT NULL,
    "status" "TransferStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" VARCHAR(1000),
    "requested_by_id" UUID,
    "submitted_at" TIMESTAMPTZ(6),
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "dispatched_by_id" UUID,
    "dispatched_at" TIMESTAMPTZ(6),
    "received_by_id" UUID,
    "received_at" TIMESTAMPTZ(6),
    "cancelled_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(6),
    "cancellation_reason" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "stock_transfers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_transfer_items" (
    "id" UUID NOT NULL,
    "transfer_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "batch_id" UUID,
    "requested_quantity" DECIMAL(14,3) NOT NULL,
    "dispatched_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "received_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "damaged_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "shortage_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),

    CONSTRAINT "stock_transfer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_import_jobs" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "created_by_id" UUID,
    "file_name" VARCHAR(255) NOT NULL,
    "status" "ProductImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "valid_rows" INTEGER NOT NULL DEFAULT 0,
    "duplicate_rows" INTEGER NOT NULL DEFAULT 0,
    "error_rows" INTEGER NOT NULL DEFAULT 0,
    "imported_rows" INTEGER NOT NULL DEFAULT 0,
    "skipped_rows" INTEGER NOT NULL DEFAULT 0,
    "column_mapping" JSONB,
    "summary" JSONB,
    "error_report" JSONB,
    "preview_rows" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "product_import_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_categories_organization_id_parent_id_is_active_idx" ON "product_categories"("organization_id", "parent_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "product_categories_organization_id_code_key" ON "product_categories"("organization_id", "code");

-- CreateIndex
CREATE INDEX "manufacturers_organization_id_name_idx" ON "manufacturers"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "manufacturers_organization_id_code_key" ON "manufacturers"("organization_id", "code");

-- CreateIndex
CREATE INDEX "brands_organization_id_name_idx" ON "brands"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "brands_organization_id_code_key" ON "brands"("organization_id", "code");

-- CreateIndex
CREATE INDEX "products_organization_id_product_type_is_active_idx" ON "products"("organization_id", "product_type", "is_active");

-- CreateIndex
CREATE INDEX "products_organization_id_category_id_idx" ON "products"("organization_id", "category_id");

-- CreateIndex
CREATE INDEX "products_organization_id_brand_id_idx" ON "products"("organization_id", "brand_id");

-- CreateIndex
CREATE INDEX "products_organization_id_name_idx" ON "products"("organization_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "products_organization_id_product_code_key" ON "products"("organization_id", "product_code");

-- CreateIndex
CREATE INDEX "product_attribute_values_organization_id_attribute_key_attr_idx" ON "product_attribute_values"("organization_id", "attribute_key", "attribute_value");

-- CreateIndex
CREATE UNIQUE INDEX "product_attribute_values_product_id_attribute_key_key" ON "product_attribute_values"("product_id", "attribute_key");

-- CreateIndex
CREATE INDEX "product_variants_organization_id_barcode_idx" ON "product_variants"("organization_id", "barcode");

-- CreateIndex
CREATE INDEX "product_variants_organization_id_product_id_is_active_idx" ON "product_variants"("organization_id", "product_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_organization_id_sku_key" ON "product_variants"("organization_id", "sku");

-- CreateIndex
CREATE INDEX "branch_product_prices_organization_id_branch_id_idx" ON "branch_product_prices"("organization_id", "branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "branch_product_prices_branch_id_variant_id_key" ON "branch_product_prices"("branch_id", "variant_id");

-- CreateIndex
CREATE INDEX "branch_inventories_organization_id_branch_id_idx" ON "branch_inventories"("organization_id", "branch_id");

-- CreateIndex
CREATE INDEX "branch_inventories_organization_id_variant_id_idx" ON "branch_inventories"("organization_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "branch_inventories_branch_id_variant_id_key" ON "branch_inventories"("branch_id", "variant_id");

-- CreateIndex
CREATE INDEX "inventory_batches_organization_id_branch_id_expiry_date_idx" ON "inventory_batches"("organization_id", "branch_id", "expiry_date");

-- CreateIndex
CREATE INDEX "inventory_batches_organization_id_variant_id_status_idx" ON "inventory_batches"("organization_id", "variant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_batches_branch_id_variant_id_batch_number_key" ON "inventory_batches"("branch_id", "variant_id", "batch_number");

-- CreateIndex
CREATE INDEX "inventory_movements_organization_id_branch_id_occurred_at_idx" ON "inventory_movements"("organization_id", "branch_id", "occurred_at");

-- CreateIndex
CREATE INDEX "inventory_movements_organization_id_variant_id_occurred_at_idx" ON "inventory_movements"("organization_id", "variant_id", "occurred_at");

-- CreateIndex
CREATE INDEX "inventory_movements_organization_id_movement_type_occurred__idx" ON "inventory_movements"("organization_id", "movement_type", "occurred_at");

-- CreateIndex
CREATE INDEX "stock_adjustments_organization_id_branch_id_created_at_idx" ON "stock_adjustments"("organization_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_organization_id_status_created_at_idx" ON "stock_transfers"("organization_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "stock_transfers_organization_id_source_branch_id_idx" ON "stock_transfers"("organization_id", "source_branch_id");

-- CreateIndex
CREATE INDEX "stock_transfers_organization_id_destination_branch_id_idx" ON "stock_transfers"("organization_id", "destination_branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfers_organization_id_transfer_number_key" ON "stock_transfers"("organization_id", "transfer_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_transfer_items_transfer_id_variant_id_key" ON "stock_transfer_items"("transfer_id", "variant_id");

-- CreateIndex
CREATE INDEX "product_import_jobs_organization_id_created_at_idx" ON "product_import_jobs"("organization_id", "created_at");

-- AddForeignKey
ALTER TABLE "catalog_sequences" ADD CONSTRAINT "catalog_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_categories" ADD CONSTRAINT "product_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "manufacturers" ADD CONSTRAINT "manufacturers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "brands" ADD CONSTRAINT "brands_manufacturer_id_fkey" FOREIGN KEY ("manufacturer_id") REFERENCES "manufacturers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_subcategory_id_fkey" FOREIGN KEY ("subcategory_id") REFERENCES "product_categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "brands"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_manufacturer_id_fkey" FOREIGN KEY ("manufacturer_id") REFERENCES "manufacturers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_values" ADD CONSTRAINT "product_attribute_values_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attribute_values" ADD CONSTRAINT "product_attribute_values_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_product_prices" ADD CONSTRAINT "branch_product_prices_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_product_prices" ADD CONSTRAINT "branch_product_prices_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_product_prices" ADD CONSTRAINT "branch_product_prices_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_inventories" ADD CONSTRAINT "branch_inventories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_inventories" ADD CONSTRAINT "branch_inventories_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_inventories" ADD CONSTRAINT "branch_inventories_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_movements" ADD CONSTRAINT "inventory_movements_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_adjustments" ADD CONSTRAINT "stock_adjustments_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_source_branch_id_fkey" FOREIGN KEY ("source_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_destination_branch_id_fkey" FOREIGN KEY ("destination_branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_dispatched_by_id_fkey" FOREIGN KEY ("dispatched_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_cancelled_by_id_fkey" FOREIGN KEY ("cancelled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_transfer_id_fkey" FOREIGN KEY ("transfer_id") REFERENCES "stock_transfers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_transfer_items" ADD CONSTRAINT "stock_transfer_items_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "inventory_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_import_jobs" ADD CONSTRAINT "product_import_jobs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_import_jobs" ADD CONSTRAINT "product_import_jobs_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Enforce database-level non-negative inventory and non-self branch transfers
ALTER TABLE "branch_inventories" ADD CONSTRAINT "branch_inventories_non_negative_on_hand" CHECK ("quantity_on_hand" >= 0);
ALTER TABLE "branch_inventories" ADD CONSTRAINT "branch_inventories_non_negative_reserved" CHECK ("reserved_quantity" >= 0);
ALTER TABLE "branch_inventories" ADD CONSTRAINT "branch_inventories_non_negative_available" CHECK ("available_quantity" >= 0);
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_non_negative_available" CHECK ("quantity_available" >= 0);
ALTER TABLE "stock_transfers" ADD CONSTRAINT "stock_transfers_no_self_branch" CHECK ("source_branch_id" <> "destination_branch_id");

-- Backfill catalog & inventory module activations for existing organizations (idempotent)
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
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
  VALUES ('catalog'), ('inventory')
) AS m("module_key")
WHERE o."deleted_at" IS NULL
ON CONFLICT ("organization_id", "module_key") DO NOTHING;

-- Backfill granular product & inventory permissions for existing system OWNER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT
  gen_random_uuid(),
  r."id",
  p."permission_key",
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('products.read'),
    ('products.create'),
    ('products.update'),
    ('products.deactivate'),
    ('products.import'),
    ('products.export'),
    ('products.manage_categories'),
    ('products.manage_brands'),
    ('products.manage_prices'),
    ('inventory.view_valuation'),
    ('inventory.manage_batches'),
    ('inventory.view_movements'),
    ('inventory.transfer.create'),
    ('inventory.transfer.approve'),
    ('inventory.transfer.dispatch'),
    ('inventory.transfer.receive'),
    ('inventory.view_low_stock')
) AS p("permission_key")
WHERE r."is_system" = true AND r."code" = 'OWNER'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

-- Backfill operational product & inventory permissions for existing system MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT
  gen_random_uuid(),
  r."id",
  p."permission_key",
  CURRENT_TIMESTAMP
FROM "roles" r
CROSS JOIN (
  VALUES
    ('products.read'),
    ('products.create'),
    ('products.update'),
    ('products.deactivate'),
    ('products.import'),
    ('products.export'),
    ('products.manage_categories'),
    ('products.manage_brands'),
    ('products.manage_prices'),
    ('inventory.view_valuation'),
    ('inventory.adjust'),
    ('inventory.manage_batches'),
    ('inventory.view_movements'),
    ('inventory.transfer.create'),
    ('inventory.transfer.approve'),
    ('inventory.transfer.dispatch'),
    ('inventory.transfer.receive'),
    ('inventory.view_low_stock')
) AS p("permission_key")
WHERE r."is_system" = true AND r."code" = 'MANAGER'
ON CONFLICT ("role_id", "permission_key") DO NOTHING;

