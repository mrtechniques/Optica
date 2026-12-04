export const PATIENT_STATUSES = ['ACTIVE', 'INACTIVE', 'ARCHIVED'] as const;
export type PatientStatus = (typeof PATIENT_STATUSES)[number];

export const REPRESENTATIVE_RELATIONSHIPS = [
  'PARENT',
  'LEGAL_GUARDIAN',
  'SPOUSE',
  'CAREGIVER',
  'AUTHORIZED_REPRESENTATIVE',
  'OTHER',
] as const;
export type RepresentativeRelationship =
  (typeof REPRESENTATIVE_RELATIONSHIPS)[number];

export const MEDICAL_HISTORY_CATEGORIES = [
  'GENERAL_MEDICAL_HISTORY',
  'OCULAR_HISTORY',
  'FAMILY_OCULAR_HISTORY',
  'ALLERGIES',
  'CURRENT_MEDICATIONS',
  'PREVIOUS_SURGERIES',
  'OTHER',
] as const;
export type MedicalHistoryCategory =
  (typeof MEDICAL_HISTORY_CATEGORIES)[number];

export const APPOINTMENT_TYPES = [
  'ROUTINE_EYE_TEST',
  'COMPREHENSIVE_EYE_EXAM',
  'FOLLOW_UP',
  'CONTACT_LENS_CONSULTATION',
  'VISION_ASSESSMENT',
  'OTHER',
] as const;
export type AppointmentType = (typeof APPOINTMENT_TYPES)[number];

export const APPOINTMENT_STATUSES = [
  'REQUESTED',
  'CONFIRMED',
  'CHECKED_IN',
  'WAITING',
  'IN_PROGRESS',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

export const CLINIC_QUEUE_STATUSES = [
  'WAITING',
  'CALLED',
  'IN_CONSULTATION',
  'COMPLETED',
  'CANCELLED',
] as const;
export type ClinicQueueStatus = (typeof CLINIC_QUEUE_STATUSES)[number];

export const ENCOUNTER_TYPES = [
  'ROUTINE',
  'COMPREHENSIVE',
  'FOLLOW_UP',
  'WALK_IN',
  'EXTERNAL_PRESCRIPTION_REVIEW',
] as const;
export type EncounterType = (typeof ENCOUNTER_TYPES)[number];

export const ENCOUNTER_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'REVIEW_PENDING',
  'COMPLETED',
  'CANCELLED',
] as const;
export type EncounterStatus = (typeof ENCOUNTER_STATUSES)[number];

export const EYE_LATERALITIES = ['OD', 'OS', 'OU'] as const;
export type EyeLaterality = (typeof EYE_LATERALITIES)[number];

export const REFRACTION_TYPES = [
  'OBJECTIVE',
  'SUBJECTIVE',
  'FINAL',
  'EXISTING_RX',
] as const;
export type RefractionType = (typeof REFRACTION_TYPES)[number];

export const PRESCRIPTION_TYPES = [
  'IN_HOUSE',
  'EXTERNAL',
  'HISTORICAL',
] as const;
export type PrescriptionType = (typeof PRESCRIPTION_TYPES)[number];

export const PRESCRIPTION_STATUSES = [
  'DRAFT',
  'ISSUED',
  'SUPERSEDED',
  'CANCELLED',
  'EXPIRED',
] as const;
export type PrescriptionStatus = (typeof PRESCRIPTION_STATUSES)[number];

export const EXTERNAL_PRESCRIPTION_STATUSES = [
  'UNVERIFIED',
  'VERIFIED',
  'REJECTED',
] as const;
export type ExternalPrescriptionStatus =
  (typeof EXTERNAL_PRESCRIPTION_STATUSES)[number];

export const CLINICAL_DOCUMENT_TYPES = [
  'PRESCRIPTION_SCAN',
  'EXTERNAL_REPORT',
  'CLINICAL_IMAGE',
  'REFERRAL',
  'OTHER',
] as const;
export type ClinicalDocumentType = (typeof CLINICAL_DOCUMENT_TYPES)[number];

export function isValidOpticalSphere(value: number): boolean {
  return value >= -30 && value <= 30;
}

export function isValidOpticalCylinder(value: number): boolean {
  return value >= -12 && value <= 12;
}

export function isValidOpticalAxis(value: number): boolean {
  return Number.isInteger(value) && value >= 1 && value <= 180;
}

export function isValidOpticalAdd(value: number): boolean {
  return value >= 0 && value <= 5;
}
