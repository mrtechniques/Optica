# Module 08 — Clinic, Appointments & Eye Testing Management

## Status
**Verified** (`0009_module08_clinic_eye_testing`)

## Patient Identity & Privacy Separation
- **CRM `Customer` vs Clinical `Patient`**: `Patient` (`PAT-000001`) is a separate clinical entity linked optionally via `customerId`. Clinical notes, histories, encounters, refractions, and prescriptions are never stored in `CustomerNote` or exposed via `/customers` endpoints.
- **Family Representatives**: `PatientRepresentative` records explicit `isGuardian`, `isAuthorizedRepresentative`, `authorizationBasis`, validity window, and consent metadata without inferring clinical access from family links alone.
- **Clinical Access Controls**: `CLINIC_VIEW_PATIENT_BASIC` (reception/operations) masks sensitive clinical fields (`medicalAlertSummary`, `bloodGroup`), while `CLINIC_VIEW_PATIENT_CLINICAL`, `CLINIC_VIEW_MEDICAL_HISTORY`, `CLINIC_ISSUE_PRESCRIPTION`, and `CLINIC_VERIFY_EXTERNAL_PRESCRIPTION` gate clinical charts and Rx actions.

## Database Models (`apps/api/prisma/schema.prisma`)
- `ClinicSequence`, `ClinicSettings`
- `Patient`, `PatientRepresentative`, `PatientMedicalHistory`
- `Appointment`, `ClinicQueueEntry`
- `ClinicalEncounter`, `VisualAcuityRecord`, `RefractionRecord`, `ExaminationMeasurement`
- `Prescription`, `PrescriptionItem`, `ExternalPrescription`, `ClinicalDocument`
- `Sale.prescriptionId` optional link for Module 07 Sales integration

## Backend (`apps/api/src/modules/clinic/`)
- `PatientsController` / `PatientsService`
- `AppointmentsController` / `AppointmentsService` (transaction-safe clinician overlap detection)
- `ClinicQueueController` / `ClinicQueueService` (`Q-001` branch/date queue, walk-in check-in, start encounter)
- `EncountersController` / `EncountersService` (visual acuity, Decimal refraction with optical range validation, IOP/segment measurements)
- `PrescriptionsController` / `PrescriptionsService` (`RX-000001`, immutable once `ISSUED`, replacement amendment workflow, HTML print)
- `ExternalPrescriptionsController` / `ExternalPrescriptionsService` (`UNVERIFIED` -> `VERIFIED` / `REJECTED`)
- `ClinicSettingsController` / `ClinicSettingsService` (branch clinic settings + live dashboard KPIs)

## Frontend (`apps/web/src/app/organization/clinic/`)
- `/organization/clinic` (Dashboard)
- `/organization/clinic/patients`, `/new`, `/[patientId]`
- `/organization/clinic/appointments`, `/new`
- `/organization/clinic/queue`
- `/organization/clinic/workspace` (Optometrist OD/OS workspace)
- `/organization/clinic/prescriptions`, `/[prescriptionId]`, `/external`, `/external/new`
- `/organization/clinic/settings`
