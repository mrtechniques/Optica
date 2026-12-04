-- CreateEnum
CREATE TYPE "SpectacleOrderType" AS ENUM ('FULL_SPECTACLE', 'FRAME_ONLY', 'LENS_ONLY', 'REPLACEMENT_LENS', 'REPAIR', 'SUNGLASSES', 'CONTACT_LENS', 'OTHER');

-- CreateEnum
CREATE TYPE "SpectacleOrderSource" AS ENUM ('IN_HOUSE_PRESCRIPTION', 'EXTERNAL_PRESCRIPTION', 'NO_PRESCRIPTION', 'EXISTING_CUSTOMER_ORDER');

-- CreateEnum
CREATE TYPE "SpectacleOrderStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'FRAME_PENDING', 'FRAME_RESERVED', 'MEASUREMENTS_PENDING', 'READY_FOR_LAB', 'SENT_TO_LAB', 'LAB_PROCESSING', 'LAB_COMPLETED', 'RECEIVED_FROM_LAB', 'QUALITY_CHECK', 'ASSEMBLY', 'READY_FOR_COLLECTION', 'PARTIALLY_DELIVERED', 'DELIVERED', 'ON_HOLD', 'CANCELLED', 'REMAKE_REQUESTED', 'REMAKE_IN_PROGRESS', 'CLOSED');

-- CreateEnum
CREATE TYPE "SpectacleOrderItemType" AS ENUM ('FRAME', 'RIGHT_LENS', 'LEFT_LENS', 'LENS_PAIR', 'ACCESSORY', 'SERVICE', 'OTHER');

-- CreateEnum
CREATE TYPE "LensCategory" AS ENUM ('SINGLE_VISION', 'BIFOCAL', 'PROGRESSIVE', 'OCCUPATIONAL', 'READING', 'COMPUTER', 'PLANO', 'OTHER');

-- CreateEnum
CREATE TYPE "LaboratoryStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BLOCKED');

-- CreateEnum
CREATE TYPE "LaboratoryOrderStatus" AS ENUM ('DRAFT', 'READY_TO_DISPATCH', 'DISPATCHED', 'ACKNOWLEDGED', 'PROCESSING', 'ON_HOLD', 'COMPLETED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "QualityInspectionOverallStatus" AS ENUM ('PASSED', 'FAILED', 'CONDITIONAL_PASS', 'REQUIRES_REWORK');

-- CreateEnum
CREATE TYPE "QualityCheckItemStatus" AS ENUM ('PASS', 'FAIL', 'NOT_APPLICABLE', 'NOT_CHECKED');

-- CreateEnum
CREATE TYPE "AssemblyFittingStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'REQUIRES_REWORK');

-- CreateEnum
CREATE TYPE "DeliveryMethod" AS ENUM ('STORE_COLLECTION', 'HOME_DELIVERY', 'COURIER', 'OTHER');

-- CreateEnum
CREATE TYPE "RemakeReason" AS ENUM ('WRONG_POWER', 'WRONG_AXIS', 'WRONG_PD', 'WRONG_FITTING_HEIGHT', 'COATING_DEFECT', 'LENS_DAMAGE', 'FRAME_DAMAGE', 'CUSTOMER_DISCOMFORT', 'PRESCRIPTION_CHANGE', 'OTHER');

-- CreateEnum
CREATE TYPE "RemakeResponsibility" AS ENUM ('LABORATORY', 'OPTICA', 'SUPPLIER', 'CUSTOMER', 'UNDETERMINED');

-- CreateTable
CREATE TABLE "spectacle_sequences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sequence_key" VARCHAR(120) NOT NULL,
    "prefix" VARCHAR(32) NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "spectacle_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "optical_laboratories" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "supplier_id" UUID,
    "laboratory_code" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "legal_name" VARCHAR(200),
    "contact_person" VARCHAR(160),
    "phone" VARCHAR(30),
    "email" VARCHAR(320),
    "address" VARCHAR(500),
    "city" VARCHAR(100),
    "state" VARCHAR(100),
    "pincode" VARCHAR(20),
    "gstin" VARCHAR(20),
    "supported_lens_types" JSONB,
    "supported_services" JSONB,
    "standard_turnaround_days" INTEGER NOT NULL DEFAULT 5,
    "payment_terms_days" INTEGER NOT NULL DEFAULT 30,
    "notes" TEXT,
    "status" "LaboratoryStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "optical_laboratories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_number" VARCHAR(40) NOT NULL,
    "sale_id" UUID,
    "invoice_id" UUID,
    "customer_id" UUID,
    "payer_customer_id" UUID,
    "ordering_customer_id" UUID,
    "wearer_customer_id" UUID,
    "patient_id" UUID,
    "prescription_id" UUID,
    "external_prescription_id" UUID,
    "order_type" "SpectacleOrderType" NOT NULL DEFAULT 'FULL_SPECTACLE',
    "order_source" "SpectacleOrderSource" NOT NULL DEFAULT 'IN_HOUSE_PRESCRIPTION',
    "status" "SpectacleOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "priority" VARCHAR(20) NOT NULL DEFAULT 'NORMAL',
    "order_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expected_completion_date" DATE,
    "actual_completion_date" DATE,
    "delivery_date" TIMESTAMPTZ(6),
    "assigned_staff_id" UUID,
    "notes" TEXT,
    "internal_notes" TEXT,
    "created_by_id" UUID,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "spectacle_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_order_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "item_type" "SpectacleOrderItemType" NOT NULL,
    "product_id" UUID,
    "product_variant_id" UUID,
    "description" VARCHAR(255) NOT NULL,
    "quantity" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "unit_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cost_price_snapshot" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "spectacle_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_frame_selections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_variant_id" UUID NOT NULL,
    "frame_brand_snapshot" VARCHAR(120),
    "model_snapshot" VARCHAR(200) NOT NULL,
    "frame_type" VARCHAR(60),
    "material" VARCHAR(60),
    "colour" VARCHAR(60),
    "eye_size" VARCHAR(20),
    "bridge_size" VARCHAR(20),
    "temple_length" VARCHAR(20),
    "frame_a" DECIMAL(6,2),
    "frame_b" DECIMAL(6,2),
    "effective_diameter" DECIMAL(6,2),
    "is_reserved" BOOLEAN NOT NULL DEFAULT false,
    "is_consumed" BOOLEAN NOT NULL DEFAULT false,
    "selected_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "selected_by_id" UUID,
    "notes" VARCHAR(500),

    CONSTRAINT "spectacle_frame_selections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lens_configurations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "order_item_id" UUID,
    "eye" "EyeLaterality" NOT NULL DEFAULT 'OU',
    "lens_category" "LensCategory" NOT NULL,
    "lens_design" VARCHAR(120),
    "lens_material" VARCHAR(120),
    "refractive_index" VARCHAR(20),
    "lens_brand" VARCHAR(120),
    "lens_model" VARCHAR(120),
    "coating" VARCHAR(120),
    "tint" VARCHAR(80),
    "photochromic" BOOLEAN NOT NULL DEFAULT false,
    "blue_filter" BOOLEAN NOT NULL DEFAULT false,
    "polarised" BOOLEAN NOT NULL DEFAULT false,
    "base_curve" DECIMAL(5,2),
    "diameter" DECIMAL(5,2),
    "edge_thickness" DECIMAL(5,2),
    "center_thickness" DECIMAL(5,2),
    "supplier_product_mapping_id" UUID,
    "lab_id" UUID,
    "purchase_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "selling_price" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" VARCHAR(500),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lens_configurations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_prescription_snapshots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "patient_id" UUID,
    "prescription_id" UUID,
    "external_prescription_id" UUID,
    "source_type" VARCHAR(40) NOT NULL,
    "source_verification_status" VARCHAR(40),
    "prescribing_clinician_name" VARCHAR(200),
    "external_prescriber_name" VARCHAR(200),
    "prescription_issued_date" DATE,
    "prescription_expiry_date" DATE,
    "od_snapshot" JSONB,
    "os_snapshot" JSONB,
    "dispensing_overrides" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spectacle_prescription_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_fitting_measurements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "eye" "EyeLaterality",
    "measurement_code" VARCHAR(60) NOT NULL,
    "measurement_value" VARCHAR(60) NOT NULL,
    "unit" VARCHAR(20) NOT NULL DEFAULT 'mm',
    "measurement_method" VARCHAR(80),
    "version" INTEGER NOT NULL DEFAULT 1,
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" VARCHAR(500),

    CONSTRAINT "spectacle_fitting_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laboratory_orders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "lab_id" UUID NOT NULL,
    "lab_order_number" VARCHAR(40) NOT NULL,
    "dispatch_date" TIMESTAMPTZ(6),
    "expected_return_date" DATE,
    "actual_return_date" TIMESTAMPTZ(6),
    "status" "LaboratoryOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "supplier_reference" VARCHAR(120),
    "delivery_reference" VARCHAR(120),
    "purchase_order_id" UUID,
    "notes" TEXT,
    "dispatched_by_id" UUID,
    "received_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "laboratory_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laboratory_order_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "laboratory_order_id" UUID NOT NULL,
    "spectacle_order_item_id" UUID,
    "lens_configuration_id" UUID,
    "eye" "EyeLaterality" NOT NULL DEFAULT 'OU',
    "lens_specifications_snapshot" JSONB NOT NULL,
    "prescription_snapshot" JSONB,
    "fitting_measurements_snapshot" JSONB,
    "quantity" DECIMAL(14,3) NOT NULL DEFAULT 1,
    "unit_cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PENDING',
    "received_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "rejected_quantity" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "rejection_reason" VARCHAR(500),
    "notes" VARCHAR(500),

    CONSTRAINT "laboratory_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "laboratory_order_history" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "laboratory_order_id" UUID NOT NULL,
    "previous_status" "LaboratoryOrderStatus",
    "new_status" "LaboratoryOrderStatus" NOT NULL,
    "action" VARCHAR(80) NOT NULL,
    "remarks" VARCHAR(500),
    "performed_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "laboratory_order_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_quality_inspections" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "laboratory_order_id" UUID,
    "inspection_number" VARCHAR(40) NOT NULL,
    "inspected_by_id" UUID,
    "inspection_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "overall_status" "QualityInspectionOverallStatus" NOT NULL,
    "is_overridden" BOOLEAN NOT NULL DEFAULT false,
    "override_reason" VARCHAR(500),
    "remarks" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spectacle_quality_inspections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_quality_check_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "inspection_id" UUID NOT NULL,
    "check_code" VARCHAR(60) NOT NULL,
    "check_label" VARCHAR(160) NOT NULL,
    "expected_value" VARCHAR(120),
    "measured_value" VARCHAR(120),
    "status" "QualityCheckItemStatus" NOT NULL DEFAULT 'NOT_CHECKED',
    "remarks" VARCHAR(300),

    CONSTRAINT "spectacle_quality_check_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_assemblies" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "assembled_by_id" UUID,
    "assembly_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fitting_status" "AssemblyFittingStatus" NOT NULL DEFAULT 'PENDING',
    "adjustment_notes" TEXT,
    "final_inspection_notes" TEXT,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "spectacle_assemblies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_deliveries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "delivered_to_customer_id" UUID,
    "delivered_to_representative_id" UUID,
    "delivery_method" "DeliveryMethod" NOT NULL DEFAULT 'STORE_COLLECTION',
    "delivery_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "delivered_by_id" UUID,
    "received_by_name" VARCHAR(200),
    "customer_acknowledgement" BOOLEAN NOT NULL DEFAULT true,
    "notes" VARCHAR(500),
    "status" VARCHAR(30) NOT NULL DEFAULT 'COMPLETED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spectacle_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_remakes" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "remake_number" VARCHAR(40) NOT NULL,
    "original_laboratory_order_id" UUID,
    "replacement_laboratory_order_id" UUID,
    "remake_reason" "RemakeReason" NOT NULL,
    "defect_category" VARCHAR(120),
    "responsibility" "RemakeResponsibility" NOT NULL DEFAULT 'UNDETERMINED',
    "status" VARCHAR(30) NOT NULL DEFAULT 'REQUESTED',
    "cost" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "notes" TEXT,
    "created_by_id" UUID,
    "approved_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "spectacle_remakes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "spectacle_warranties" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "coverage_type" VARCHAR(80) NOT NULL,
    "start_date" DATE NOT NULL,
    "expiry_date" DATE NOT NULL,
    "terms" TEXT,
    "status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spectacle_warranties_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_sequences_organization_id_sequence_key_key" ON "spectacle_sequences"("organization_id", "sequence_key");

-- CreateIndex
CREATE INDEX "optical_laboratories_organization_id_status_idx" ON "optical_laboratories"("organization_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "optical_laboratories_organization_id_laboratory_code_key" ON "optical_laboratories"("organization_id", "laboratory_code");

-- CreateIndex
CREATE INDEX "spectacle_orders_organization_id_branch_id_status_order_dat_idx" ON "spectacle_orders"("organization_id", "branch_id", "status", "order_date");

-- CreateIndex
CREATE INDEX "spectacle_orders_organization_id_patient_id_idx" ON "spectacle_orders"("organization_id", "patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_orders_organization_id_order_number_key" ON "spectacle_orders"("organization_id", "order_number");

-- CreateIndex
CREATE INDEX "spectacle_order_items_order_id_idx" ON "spectacle_order_items"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_frame_selections_order_id_key" ON "spectacle_frame_selections"("order_id");

-- CreateIndex
CREATE INDEX "lens_configurations_order_id_idx" ON "lens_configurations"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_prescription_snapshots_order_id_key" ON "spectacle_prescription_snapshots"("order_id");

-- CreateIndex
CREATE INDEX "spectacle_fitting_measurements_order_id_measurement_code_idx" ON "spectacle_fitting_measurements"("order_id", "measurement_code");

-- CreateIndex
CREATE INDEX "laboratory_orders_organization_id_branch_id_status_idx" ON "laboratory_orders"("organization_id", "branch_id", "status");

-- CreateIndex
CREATE INDEX "laboratory_orders_order_id_idx" ON "laboratory_orders"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "laboratory_orders_organization_id_lab_order_number_key" ON "laboratory_orders"("organization_id", "lab_order_number");

-- CreateIndex
CREATE INDEX "laboratory_order_items_laboratory_order_id_idx" ON "laboratory_order_items"("laboratory_order_id");

-- CreateIndex
CREATE INDEX "laboratory_order_history_laboratory_order_id_created_at_idx" ON "laboratory_order_history"("laboratory_order_id", "created_at");

-- CreateIndex
CREATE INDEX "spectacle_quality_inspections_order_id_idx" ON "spectacle_quality_inspections"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_quality_inspections_organization_id_inspection_nu_key" ON "spectacle_quality_inspections"("organization_id", "inspection_number");

-- CreateIndex
CREATE INDEX "spectacle_quality_check_items_inspection_id_idx" ON "spectacle_quality_check_items"("inspection_id");

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_assemblies_order_id_key" ON "spectacle_assemblies"("order_id");

-- CreateIndex
CREATE INDEX "spectacle_deliveries_order_id_idx" ON "spectacle_deliveries"("order_id");

-- CreateIndex
CREATE INDEX "spectacle_remakes_order_id_idx" ON "spectacle_remakes"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "spectacle_remakes_organization_id_remake_number_key" ON "spectacle_remakes"("organization_id", "remake_number");

-- CreateIndex
CREATE INDEX "spectacle_warranties_order_id_idx" ON "spectacle_warranties"("order_id");

-- AddForeignKey
ALTER TABLE "spectacle_sequences" ADD CONSTRAINT "spectacle_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "optical_laboratories" ADD CONSTRAINT "optical_laboratories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "optical_laboratories" ADD CONSTRAINT "optical_laboratories_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_payer_customer_id_fkey" FOREIGN KEY ("payer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_ordering_customer_id_fkey" FOREIGN KEY ("ordering_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_wearer_customer_id_fkey" FOREIGN KEY ("wearer_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_external_prescription_id_fkey" FOREIGN KEY ("external_prescription_id") REFERENCES "external_prescriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_orders" ADD CONSTRAINT "spectacle_orders_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_order_items" ADD CONSTRAINT "spectacle_order_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_order_items" ADD CONSTRAINT "spectacle_order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_frame_selections" ADD CONSTRAINT "spectacle_frame_selections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_frame_selections" ADD CONSTRAINT "spectacle_frame_selections_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lens_configurations" ADD CONSTRAINT "lens_configurations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lens_configurations" ADD CONSTRAINT "lens_configurations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lens_configurations" ADD CONSTRAINT "lens_configurations_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "spectacle_order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lens_configurations" ADD CONSTRAINT "lens_configurations_lab_id_fkey" FOREIGN KEY ("lab_id") REFERENCES "optical_laboratories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_prescription_snapshots" ADD CONSTRAINT "spectacle_prescription_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_prescription_snapshots" ADD CONSTRAINT "spectacle_prescription_snapshots_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_fitting_measurements" ADD CONSTRAINT "spectacle_fitting_measurements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_fitting_measurements" ADD CONSTRAINT "spectacle_fitting_measurements_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_orders" ADD CONSTRAINT "laboratory_orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_orders" ADD CONSTRAINT "laboratory_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_orders" ADD CONSTRAINT "laboratory_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_orders" ADD CONSTRAINT "laboratory_orders_lab_id_fkey" FOREIGN KEY ("lab_id") REFERENCES "optical_laboratories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_orders" ADD CONSTRAINT "laboratory_orders_dispatched_by_id_fkey" FOREIGN KEY ("dispatched_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_orders" ADD CONSTRAINT "laboratory_orders_received_by_id_fkey" FOREIGN KEY ("received_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_items" ADD CONSTRAINT "laboratory_order_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_items" ADD CONSTRAINT "laboratory_order_items_laboratory_order_id_fkey" FOREIGN KEY ("laboratory_order_id") REFERENCES "laboratory_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_items" ADD CONSTRAINT "laboratory_order_items_spectacle_order_item_id_fkey" FOREIGN KEY ("spectacle_order_item_id") REFERENCES "spectacle_order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_items" ADD CONSTRAINT "laboratory_order_items_lens_configuration_id_fkey" FOREIGN KEY ("lens_configuration_id") REFERENCES "lens_configurations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_history" ADD CONSTRAINT "laboratory_order_history_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_history" ADD CONSTRAINT "laboratory_order_history_laboratory_order_id_fkey" FOREIGN KEY ("laboratory_order_id") REFERENCES "laboratory_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "laboratory_order_history" ADD CONSTRAINT "laboratory_order_history_performed_by_id_fkey" FOREIGN KEY ("performed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_inspections" ADD CONSTRAINT "spectacle_quality_inspections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_inspections" ADD CONSTRAINT "spectacle_quality_inspections_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_inspections" ADD CONSTRAINT "spectacle_quality_inspections_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_inspections" ADD CONSTRAINT "spectacle_quality_inspections_laboratory_order_id_fkey" FOREIGN KEY ("laboratory_order_id") REFERENCES "laboratory_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_inspections" ADD CONSTRAINT "spectacle_quality_inspections_inspected_by_id_fkey" FOREIGN KEY ("inspected_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_check_items" ADD CONSTRAINT "spectacle_quality_check_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_quality_check_items" ADD CONSTRAINT "spectacle_quality_check_items_inspection_id_fkey" FOREIGN KEY ("inspection_id") REFERENCES "spectacle_quality_inspections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_assemblies" ADD CONSTRAINT "spectacle_assemblies_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_assemblies" ADD CONSTRAINT "spectacle_assemblies_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_assemblies" ADD CONSTRAINT "spectacle_assemblies_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_assemblies" ADD CONSTRAINT "spectacle_assemblies_assembled_by_id_fkey" FOREIGN KEY ("assembled_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_deliveries" ADD CONSTRAINT "spectacle_deliveries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_deliveries" ADD CONSTRAINT "spectacle_deliveries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_deliveries" ADD CONSTRAINT "spectacle_deliveries_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_deliveries" ADD CONSTRAINT "spectacle_deliveries_delivered_to_customer_id_fkey" FOREIGN KEY ("delivered_to_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_deliveries" ADD CONSTRAINT "spectacle_deliveries_delivered_by_id_fkey" FOREIGN KEY ("delivered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_remakes" ADD CONSTRAINT "spectacle_remakes_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_remakes" ADD CONSTRAINT "spectacle_remakes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_remakes" ADD CONSTRAINT "spectacle_remakes_original_laboratory_order_id_fkey" FOREIGN KEY ("original_laboratory_order_id") REFERENCES "laboratory_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_remakes" ADD CONSTRAINT "spectacle_remakes_replacement_laboratory_order_id_fkey" FOREIGN KEY ("replacement_laboratory_order_id") REFERENCES "laboratory_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_remakes" ADD CONSTRAINT "spectacle_remakes_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_remakes" ADD CONSTRAINT "spectacle_remakes_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_warranties" ADD CONSTRAINT "spectacle_warranties_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spectacle_warranties" ADD CONSTRAINT "spectacle_warranties_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "spectacle_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Module 09 CHECK constraints
ALTER TABLE "spectacle_order_items" ADD CONSTRAINT "spectacle_order_items_qty_gt_zero_chk" CHECK ("quantity" > 0);
ALTER TABLE "laboratory_order_items" ADD CONSTRAINT "laboratory_order_items_qty_bounds_chk" CHECK ("quantity" > 0 AND "received_quantity" >= 0 AND "rejected_quantity" >= 0 AND ("received_quantity" + "rejected_quantity") <= "quantity");

-- Backfill ModuleActivation for 'orders' and 'laboratories' on existing organizations
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", m."module_key", true, NOW(), NOW(), NOW()
FROM "organizations" o
CROSS JOIN (VALUES ('orders'), ('laboratories')) AS m("module_key")
WHERE NOT EXISTS (
  SELECT 1 FROM "module_activations" ma
  WHERE ma."organization_id" = o."id" AND ma."module_key" = m."module_key"
);

-- Backfill Module 09 permissions for existing OWNER and MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('orders.read'),
    ('orders.write'),
    ('orders.complete'),
    ('spectacle_orders.view'),
    ('spectacle_orders.create'),
    ('spectacle_orders.update'),
    ('spectacle_orders.confirm'),
    ('spectacle_orders.cancel'),
    ('spectacle_orders.manage_frame'),
    ('spectacle_orders.manage_lens'),
    ('spectacle_orders.manage_measurements'),
    ('spectacle_orders.manage_laboratories'),
    ('spectacle_orders.create_lab_order'),
    ('spectacle_orders.dispatch_lab_order'),
    ('spectacle_orders.update_lab_status'),
    ('spectacle_orders.receive_lab_order'),
    ('spectacle_orders.perform_quality_check'),
    ('spectacle_orders.override_quality_failure'),
    ('spectacle_orders.assemble'),
    ('spectacle_orders.deliver'),
    ('spectacle_orders.create_remake'),
    ('spectacle_orders.approve_remake'),
    ('spectacle_orders.manage_warranty'),
    ('spectacle_orders.view_costs'),
    ('spectacle_orders.view_reports'),
    ('spectacle_orders.export')
) AS p("permission_key")
WHERE r."code" IN ('OWNER', 'MANAGER')
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );

-- Grant OWNER prescription snapshot view on spectacle orders
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", 'spectacle_orders.view_prescription', NOW()
FROM "roles" r
WHERE r."code" = 'OWNER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = 'spectacle_orders.view_prescription'
  );
