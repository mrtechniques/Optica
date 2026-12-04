-- CreateEnum
CREATE TYPE "PatientStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "RepresentativeRelationship" AS ENUM ('PARENT', 'LEGAL_GUARDIAN', 'SPOUSE', 'CAREGIVER', 'AUTHORIZED_REPRESENTATIVE', 'OTHER');

-- CreateEnum
CREATE TYPE "RepresentativeStatus" AS ENUM ('ACTIVE', 'REVOKED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "MedicalHistoryCategory" AS ENUM ('GENERAL_MEDICAL_HISTORY', 'OCULAR_HISTORY', 'FAMILY_OCULAR_HISTORY', 'ALLERGIES', 'CURRENT_MEDICATIONS', 'PREVIOUS_SURGERIES', 'OTHER');

-- CreateEnum
CREATE TYPE "AppointmentType" AS ENUM ('ROUTINE_EYE_TEST', 'COMPREHENSIVE_EYE_EXAM', 'FOLLOW_UP', 'CONTACT_LENS_CONSULTATION', 'VISION_ASSESSMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('REQUESTED', 'CONFIRMED', 'CHECKED_IN', 'WAITING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW');

-- CreateEnum
CREATE TYPE "ClinicQueueStatus" AS ENUM ('WAITING', 'CALLED', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EncounterType" AS ENUM ('ROUTINE', 'COMPREHENSIVE', 'FOLLOW_UP', 'WALK_IN', 'EXTERNAL_PRESCRIPTION_REVIEW');

-- CreateEnum
CREATE TYPE "EncounterStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'REVIEW_PENDING', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EyeLaterality" AS ENUM ('OD', 'OS', 'OU');

-- CreateEnum
CREATE TYPE "RefractionType" AS ENUM ('OBJECTIVE', 'SUBJECTIVE', 'FINAL', 'EXISTING_RX');

-- CreateEnum
CREATE TYPE "PrescriptionType" AS ENUM ('IN_HOUSE', 'EXTERNAL', 'HISTORICAL');

-- CreateEnum
CREATE TYPE "PrescriptionStatus" AS ENUM ('DRAFT', 'ISSUED', 'SUPERSEDED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ExternalPrescriptionStatus" AS ENUM ('UNVERIFIED', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ClinicalDocumentType" AS ENUM ('PRESCRIPTION_SCAN', 'EXTERNAL_REPORT', 'CLINICAL_IMAGE', 'REFERRAL', 'OTHER');

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "prescription_id" UUID;

-- CreateTable
CREATE TABLE "clinic_sequences" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "sequence_key" VARCHAR(120) NOT NULL,
    "prefix" VARCHAR(32) NOT NULL,
    "last_value" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinic_sequences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_settings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "default_appointment_duration_min" INTEGER NOT NULL DEFAULT 30,
    "default_prescription_valid_days" INTEGER NOT NULL DEFAULT 365,
    "require_doctor_review_for_comp" BOOLEAN NOT NULL DEFAULT false,
    "operating_hours" JSONB,
    "allowed_appointment_types" JSONB,
    "queue_prefix" VARCHAR(10) NOT NULL DEFAULT 'Q',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinic_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "customer_id" UUID,
    "patient_number" VARCHAR(40) NOT NULL,
    "first_name" VARCHAR(120) NOT NULL,
    "last_name" VARCHAR(120),
    "preferred_name" VARCHAR(240),
    "date_of_birth" DATE,
    "gender" "CustomerGender",
    "blood_group" VARCHAR(10),
    "occupation" VARCHAR(120),
    "primary_contact" VARCHAR(30),
    "emergency_contact" VARCHAR(120),
    "medical_alert_summary" VARCHAR(500),
    "status" "PatientStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_representatives" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "representative_customer_id" UUID NOT NULL,
    "relationship" "RepresentativeRelationship" NOT NULL,
    "is_guardian" BOOLEAN NOT NULL DEFAULT false,
    "is_authorized_representative" BOOLEAN NOT NULL DEFAULT false,
    "authorization_basis" VARCHAR(255),
    "valid_from" DATE,
    "valid_until" DATE,
    "consent_recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consent_recorded_by_id" UUID,
    "status" "RepresentativeStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patient_representatives_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_medical_histories" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "category" "MedicalHistoryCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "source" VARCHAR(120),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patient_medical_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "appointment_number" VARCHAR(40) NOT NULL,
    "appointment_date" DATE NOT NULL,
    "start_time" TIMESTAMPTZ(6) NOT NULL,
    "end_time" TIMESTAMPTZ(6) NOT NULL,
    "appointment_type" "AppointmentType" NOT NULL DEFAULT 'ROUTINE_EYE_TEST',
    "status" "AppointmentStatus" NOT NULL DEFAULT 'REQUESTED',
    "reason" VARCHAR(500),
    "assigned_optometrist_id" UUID,
    "assigned_doctor_id" UUID,
    "booked_by_id" UUID,
    "booking_customer_id" UUID,
    "guardian_customer_id" UUID,
    "notes" TEXT,
    "cancellation_reason" VARCHAR(500),
    "checked_in_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinic_queue_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "appointment_id" UUID,
    "queue_date" DATE NOT NULL,
    "queue_number" VARCHAR(20) NOT NULL,
    "status" "ClinicQueueStatus" NOT NULL DEFAULT 'WAITING',
    "assigned_clinician_id" UUID,
    "checked_in_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "called_at" TIMESTAMPTZ(6),
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinic_queue_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_encounters" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "appointment_id" UUID,
    "encounter_number" VARCHAR(40) NOT NULL,
    "encounter_date" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "encounter_type" "EncounterType" NOT NULL DEFAULT 'ROUTINE',
    "status" "EncounterStatus" NOT NULL DEFAULT 'OPEN',
    "chief_complaint" TEXT,
    "clinical_notes" TEXT,
    "follow_up_date" DATE,
    "optometrist_id" UUID,
    "doctor_id" UUID,
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clinical_encounters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "visual_acuity_records" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "eye" "EyeLaterality" NOT NULL,
    "measurement_type" VARCHAR(60) NOT NULL,
    "distance_vision" VARCHAR(40),
    "near_vision" VARCHAR(40),
    "aided_vision" VARCHAR(40),
    "unaided_vision" VARCHAR(40),
    "pinhole_vision" VARCHAR(40),
    "notes" VARCHAR(500),
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "visual_acuity_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refraction_records" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "refraction_type" "RefractionType" NOT NULL,
    "eye" "EyeLaterality" NOT NULL,
    "sphere" DECIMAL(6,2),
    "cylinder" DECIMAL(6,2),
    "axis" INTEGER,
    "add" DECIMAL(5,2),
    "prism" DECIMAL(5,2),
    "prism_base" VARCHAR(20),
    "visual_acuity" VARCHAR(40),
    "pupillary_distance" DECIMAL(5,2),
    "notes" VARCHAR(500),
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refraction_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "examination_measurements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "encounter_id" UUID NOT NULL,
    "measurement_code" VARCHAR(60) NOT NULL,
    "measurement_name" VARCHAR(120) NOT NULL,
    "value" VARCHAR(120) NOT NULL,
    "unit" VARCHAR(40),
    "eye" "EyeLaterality",
    "method" VARCHAR(120),
    "notes" VARCHAR(500),
    "recorded_by_id" UUID,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "examination_measurements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescriptions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "encounter_id" UUID,
    "prescription_number" VARCHAR(40) NOT NULL,
    "prescription_type" "PrescriptionType" NOT NULL DEFAULT 'IN_HOUSE',
    "status" "PrescriptionStatus" NOT NULL DEFAULT 'DRAFT',
    "issued_date" DATE,
    "expiry_date" DATE,
    "prescribing_clinician_id" UUID,
    "external_prescriber_name" VARCHAR(200),
    "external_prescriber_reg_no" VARCHAR(100),
    "source_document_reference" VARCHAR(500),
    "superseded_by_id" UUID,
    "clinical_notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prescription_items" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "prescription_id" UUID NOT NULL,
    "eye" "EyeLaterality" NOT NULL,
    "sphere" DECIMAL(6,2),
    "cylinder" DECIMAL(6,2),
    "axis" INTEGER,
    "add" DECIMAL(5,2),
    "prism" DECIMAL(5,2),
    "prism_base" VARCHAR(20),
    "distance_pd" DECIMAL(5,2),
    "near_pd" DECIMAL(5,2),
    "lens_type_recommendation" VARCHAR(120),
    "usage_recommendation" VARCHAR(120),
    "notes" VARCHAR(500),

    CONSTRAINT "prescription_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_prescriptions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "external_prescriber_name" VARCHAR(200) NOT NULL,
    "clinic_or_hospital_name" VARCHAR(200),
    "registration_number" VARCHAR(100),
    "prescription_date" DATE NOT NULL,
    "expiry_date" DATE,
    "measurements" JSONB NOT NULL,
    "document_reference" VARCHAR(500),
    "verification_status" "ExternalPrescriptionStatus" NOT NULL DEFAULT 'UNVERIFIED',
    "rejection_reason" VARCHAR(500),
    "entered_by_id" UUID,
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "external_prescriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clinical_documents" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "encounter_id" UUID,
    "document_type" "ClinicalDocumentType" NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "storage_reference" VARCHAR(500) NOT NULL,
    "uploaded_by_id" UUID,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" VARCHAR(500),

    CONSTRAINT "clinical_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "clinic_sequences_organization_id_sequence_key_key" ON "clinic_sequences"("organization_id", "sequence_key");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_settings_branch_id_key" ON "clinic_settings"("branch_id");

-- CreateIndex
CREATE INDEX "clinic_settings_organization_id_idx" ON "clinic_settings"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "patients_customer_id_key" ON "patients"("customer_id");

-- CreateIndex
CREATE INDEX "patients_organization_id_status_created_at_idx" ON "patients"("organization_id", "status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "patients_organization_id_patient_number_key" ON "patients"("organization_id", "patient_number");

-- CreateIndex
CREATE INDEX "patient_representatives_patient_id_idx" ON "patient_representatives"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "patient_representatives_organization_id_patient_id_represen_key" ON "patient_representatives"("organization_id", "patient_id", "representative_customer_id");

-- CreateIndex
CREATE INDEX "patient_medical_histories_organization_id_patient_id_catego_idx" ON "patient_medical_histories"("organization_id", "patient_id", "category");

-- CreateIndex
CREATE INDEX "appointments_organization_id_branch_id_appointment_date_sta_idx" ON "appointments"("organization_id", "branch_id", "appointment_date", "status");

-- CreateIndex
CREATE INDEX "appointments_assigned_optometrist_id_start_time_end_time_idx" ON "appointments"("assigned_optometrist_id", "start_time", "end_time");

-- CreateIndex
CREATE INDEX "appointments_assigned_doctor_id_start_time_end_time_idx" ON "appointments"("assigned_doctor_id", "start_time", "end_time");

-- CreateIndex
CREATE UNIQUE INDEX "appointments_organization_id_appointment_number_key" ON "appointments"("organization_id", "appointment_number");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_queue_entries_appointment_id_key" ON "clinic_queue_entries"("appointment_id");

-- CreateIndex
CREATE INDEX "clinic_queue_entries_organization_id_branch_id_queue_date_s_idx" ON "clinic_queue_entries"("organization_id", "branch_id", "queue_date", "status");

-- CreateIndex
CREATE UNIQUE INDEX "clinic_queue_entries_branch_id_queue_date_queue_number_key" ON "clinic_queue_entries"("branch_id", "queue_date", "queue_number");

-- CreateIndex
CREATE UNIQUE INDEX "clinical_encounters_appointment_id_key" ON "clinical_encounters"("appointment_id");

-- CreateIndex
CREATE INDEX "clinical_encounters_organization_id_branch_id_encounter_dat_idx" ON "clinical_encounters"("organization_id", "branch_id", "encounter_date", "status");

-- CreateIndex
CREATE INDEX "clinical_encounters_patient_id_idx" ON "clinical_encounters"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "clinical_encounters_organization_id_encounter_number_key" ON "clinical_encounters"("organization_id", "encounter_number");

-- CreateIndex
CREATE INDEX "visual_acuity_records_encounter_id_idx" ON "visual_acuity_records"("encounter_id");

-- CreateIndex
CREATE INDEX "refraction_records_encounter_id_idx" ON "refraction_records"("encounter_id");

-- CreateIndex
CREATE INDEX "examination_measurements_encounter_id_idx" ON "examination_measurements"("encounter_id");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_superseded_by_id_key" ON "prescriptions"("superseded_by_id");

-- CreateIndex
CREATE INDEX "prescriptions_organization_id_patient_id_status_idx" ON "prescriptions"("organization_id", "patient_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "prescriptions_organization_id_prescription_number_key" ON "prescriptions"("organization_id", "prescription_number");

-- CreateIndex
CREATE UNIQUE INDEX "prescription_items_prescription_id_eye_key" ON "prescription_items"("prescription_id", "eye");

-- CreateIndex
CREATE INDEX "external_prescriptions_organization_id_patient_id_verificat_idx" ON "external_prescriptions"("organization_id", "patient_id", "verification_status");

-- CreateIndex
CREATE INDEX "clinical_documents_organization_id_patient_id_idx" ON "clinical_documents"("organization_id", "patient_id");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_sequences" ADD CONSTRAINT "clinic_sequences_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_settings" ADD CONSTRAINT "clinic_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_settings" ADD CONSTRAINT "clinic_settings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_representatives" ADD CONSTRAINT "patient_representatives_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_representatives" ADD CONSTRAINT "patient_representatives_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_representatives" ADD CONSTRAINT "patient_representatives_representative_customer_id_fkey" FOREIGN KEY ("representative_customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_representatives" ADD CONSTRAINT "patient_representatives_consent_recorded_by_id_fkey" FOREIGN KEY ("consent_recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_medical_histories" ADD CONSTRAINT "patient_medical_histories_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_medical_histories" ADD CONSTRAINT "patient_medical_histories_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_medical_histories" ADD CONSTRAINT "patient_medical_histories_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_assigned_optometrist_id_fkey" FOREIGN KEY ("assigned_optometrist_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_assigned_doctor_id_fkey" FOREIGN KEY ("assigned_doctor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_booked_by_id_fkey" FOREIGN KEY ("booked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_booking_customer_id_fkey" FOREIGN KEY ("booking_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_guardian_customer_id_fkey" FOREIGN KEY ("guardian_customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_queue_entries" ADD CONSTRAINT "clinic_queue_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_queue_entries" ADD CONSTRAINT "clinic_queue_entries_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_queue_entries" ADD CONSTRAINT "clinic_queue_entries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_queue_entries" ADD CONSTRAINT "clinic_queue_entries_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinic_queue_entries" ADD CONSTRAINT "clinic_queue_entries_assigned_clinician_id_fkey" FOREIGN KEY ("assigned_clinician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_optometrist_id_fkey" FOREIGN KEY ("optometrist_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_doctor_id_fkey" FOREIGN KEY ("doctor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_encounters" ADD CONSTRAINT "clinical_encounters_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visual_acuity_records" ADD CONSTRAINT "visual_acuity_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visual_acuity_records" ADD CONSTRAINT "visual_acuity_records_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "clinical_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "visual_acuity_records" ADD CONSTRAINT "visual_acuity_records_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refraction_records" ADD CONSTRAINT "refraction_records_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refraction_records" ADD CONSTRAINT "refraction_records_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "clinical_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refraction_records" ADD CONSTRAINT "refraction_records_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_measurements" ADD CONSTRAINT "examination_measurements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_measurements" ADD CONSTRAINT "examination_measurements_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "clinical_encounters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "examination_measurements" ADD CONSTRAINT "examination_measurements_recorded_by_id_fkey" FOREIGN KEY ("recorded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "clinical_encounters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_prescribing_clinician_id_fkey" FOREIGN KEY ("prescribing_clinician_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescriptions" ADD CONSTRAINT "prescriptions_superseded_by_id_fkey" FOREIGN KEY ("superseded_by_id") REFERENCES "prescriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_prescription_id_fkey" FOREIGN KEY ("prescription_id") REFERENCES "prescriptions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_prescriptions" ADD CONSTRAINT "external_prescriptions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_prescriptions" ADD CONSTRAINT "external_prescriptions_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_prescriptions" ADD CONSTRAINT "external_prescriptions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_prescriptions" ADD CONSTRAINT "external_prescriptions_entered_by_id_fkey" FOREIGN KEY ("entered_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_prescriptions" ADD CONSTRAINT "external_prescriptions_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "clinical_encounters"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clinical_documents" ADD CONSTRAINT "clinical_documents_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Module 08 CHECK constraints
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_time_order_chk" CHECK ("end_time" > "start_time");
ALTER TABLE "refraction_records" ADD CONSTRAINT "refraction_records_axis_range_chk" CHECK ("axis" IS NULL OR ("axis" >= 1 AND "axis" <= 180));
ALTER TABLE "prescription_items" ADD CONSTRAINT "prescription_items_axis_range_chk" CHECK ("axis" IS NULL OR ("axis" >= 1 AND "axis" <= 180));

-- Backfill ModuleActivation for 'clinic' on existing organizations
INSERT INTO "module_activations" ("id", "organization_id", "module_key", "is_enabled", "enabled_at", "created_at", "updated_at")
SELECT gen_random_uuid(), o."id", 'clinic', true, NOW(), NOW(), NOW()
FROM "organizations" o
WHERE NOT EXISTS (
  SELECT 1 FROM "module_activations" ma
  WHERE ma."organization_id" = o."id" AND ma."module_key" = 'clinic'
);

-- Backfill Module 08 permissions for existing OWNER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('clinic.read'),
    ('clinic.write'),
    ('clinic.prescribe'),
    ('clinic.view_dashboard'),
    ('clinic.view_appointments'),
    ('clinic.create_appointment'),
    ('clinic.update_appointment'),
    ('clinic.cancel_appointment'),
    ('clinic.checkin_patient'),
    ('clinic.register_patient'),
    ('clinic.view_patient_basic'),
    ('clinic.view_patient_clinical'),
    ('clinic.update_patient_clinical'),
    ('clinic.view_medical_history'),
    ('clinic.manage_medical_history'),
    ('clinic.start_encounter'),
    ('clinic.update_encounter'),
    ('clinic.complete_encounter'),
    ('clinic.record_visual_acuity'),
    ('clinic.record_refraction'),
    ('clinic.record_measurements'),
    ('clinic.create_prescription'),
    ('clinic.issue_prescription'),
    ('clinic.amend_prescription'),
    ('clinic.verify_external_prescription'),
    ('clinic.upload_documents'),
    ('clinic.view_documents'),
    ('clinic.view_clinical_reports'),
    ('clinic.export_clinical_records')
) AS p("permission_key")
WHERE r."code" = 'OWNER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );

-- Backfill Module 08 operational permissions for existing MANAGER roles
INSERT INTO "role_permissions" ("id", "role_id", "permission_key", "created_at")
SELECT gen_random_uuid(), r."id", p."permission_key", NOW()
FROM "roles" r
CROSS JOIN (
  VALUES
    ('clinic.view_dashboard'),
    ('clinic.view_appointments'),
    ('clinic.create_appointment'),
    ('clinic.update_appointment'),
    ('clinic.cancel_appointment'),
    ('clinic.checkin_patient'),
    ('clinic.register_patient'),
    ('clinic.view_patient_basic'),
    ('clinic.view_clinical_reports')
) AS p("permission_key")
WHERE r."code" = 'MANAGER'
  AND NOT EXISTS (
    SELECT 1 FROM "role_permissions" rp
    WHERE rp."role_id" = r."id" AND rp."permission_key" = p."permission_key"
  );
