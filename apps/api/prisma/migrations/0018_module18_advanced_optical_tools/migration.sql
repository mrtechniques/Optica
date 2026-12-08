-- CreateTable
CREATE TABLE "optical_formula_versions" (
    "id" UUID NOT NULL,
    "formula_key" VARCHAR(80) NOT NULL,
    "version" VARCHAR(20) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "formula_expression" VARCHAR(500) NOT NULL,
    "source_reference" VARCHAR(300) NOT NULL,
    "sign_convention" VARCHAR(400) NOT NULL,
    "rounding_rule" VARCHAR(200) NOT NULL,
    "assumptions" VARCHAR(500),
    "professional_review_status" VARCHAR(80) NOT NULL DEFAULT 'STANDARD_TEXTBOOK_PENDING_CLINICAL_SIGN_OFF',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "optical_formula_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "optical_calculation_records" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "patient_id" UUID,
    "customer_id" UUID,
    "prescription_id" UUID,
    "spectacle_order_id" UUID,
    "calculation_type" VARCHAR(80) NOT NULL,
    "formula_version_id" UUID,
    "input_snapshot" JSONB NOT NULL,
    "output_snapshot" JSONB NOT NULL,
    "notes" VARCHAR(500),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "optical_calculation_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "optical_reference_entries" (
    "id" UUID NOT NULL,
    "entry_key" VARCHAR(80) NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "title" VARCHAR(160) NOT NULL,
    "summary" VARCHAR(500) NOT NULL,
    "formula_text" VARCHAR(500),
    "units" VARCHAR(120),
    "example_text" TEXT,
    "source_attribution" VARCHAR(300) NOT NULL,
    "content_version" VARCHAR(20) NOT NULL DEFAULT '1.0',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "optical_reference_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "optical_formula_versions_formula_key_version_key" ON "optical_formula_versions"("formula_key", "version");

-- CreateIndex
CREATE INDEX "optical_calculation_records_organization_id_created_at_idx" ON "optical_calculation_records"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "optical_calculation_records_organization_id_patient_id_idx" ON "optical_calculation_records"("organization_id", "patient_id");

-- CreateIndex
CREATE INDEX "optical_calculation_records_organization_id_spectacle_order_idx" ON "optical_calculation_records"("organization_id", "spectacle_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "optical_reference_entries_entry_key_key" ON "optical_reference_entries"("entry_key");

-- AddForeignKey
ALTER TABLE "optical_calculation_records" ADD CONSTRAINT "optical_calculation_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "optical_calculation_records" ADD CONSTRAINT "optical_calculation_records_formula_version_id_fkey" FOREIGN KEY ("formula_version_id") REFERENCES "optical_formula_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

