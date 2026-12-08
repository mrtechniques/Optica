# Module 16 — Customer Portal Architecture Audit & Plan

## 1. Existing Architecture Findings
- **Authentication & Guards**: Global `APP_GUARD`s (`JwtAuthGuard`, `OrganizationContextGuard`, `BranchContextGuard`, `ModuleActivationGuard`, `PermissionsGuard`) enforce staff `User` JWTs. Annotating `CustomerPortalController` and `CustomerPortalAuthController` with `@Public()` and guarding with `CustomerPortalAuthGuard` + `CustomerPortalPermissionsGuard` guarantees strict isolation: staff JWTs and platform JWTs are rejected (`401`), and customer portal tokens (`tokenScope: 'PORTAL'`) cannot access `/api/v1/organization/*` or `/api/v1/platform/*`.
- **CRM & Family (Modules 04 & 04.1)**: `Customer` is organization-scoped with `CustomerRelationship` (`isPrimaryContact`, `isAuthorizedRepresentative`), `careOfName`, and `primaryAccountHolderId`.
- **Clinical & Prescriptions (Module 08)**: `Patient` (`customerId` unique link), `PatientRepresentative` (`patientId`, `representativeCustomerId`, `status`, validity window), `Prescription`, `PrescriptionItem`, `ExternalPrescription`, `ClinicalDocument`, and `Appointment`.
- **Spectacle Orders & Financial (Modules 07 & 09)**: `SpectacleOrder` (`customerId`, `payerCustomerId`, `orderingCustomerId`, `wearerCustomerId`, `patientId`) and `Sale` / `SalesInvoice` / `SalePayment` distinguish payers from wearers.
- **Notifications (Module 11)**: `Notification` and `NotificationPreference` already support customer recipients.

## 2. Schema & Implementation Plan
1. **Database (`0016_module16_customer_portal`)**: Add `CustomerPortalAccount`, `CustomerPortalLink`, `CustomerPortalSession`, `CustomerPortalInvitation`, `CustomerPortalSupportTicket`, and `CustomerPortalSupportMessage`. Do not duplicate `User`, `Customer`, `Patient`, `Appointment`, `Prescription`, `SpectacleOrder`, `SalesInvoice`, `SalePayment`, or `Notification`.
2. **Backend (`apps/api/src/modules/customer-portal/`)**:
   - Auth, registration, linking, email verification, password reset, HttpOnly refresh cookie + bearer access token, session revocation, multi-shop organization switching.
   - Scoped services for Dashboard, Profile, Family, Prescriptions (strict representative/patient checks), Appointments (concurrency-safe slot check), Orders (simplified timeline mapped from real `SpectacleOrderStatus`/`LaboratoryOrderStatus`, stripping internal costs/notes), Invoices/Payments (read-only, zero accounting voucher exposure), Documents (HMAC-signed access contract), Notifications, and Support Enquiries.
3. **Frontend (`apps/web/src/app/portal/`)**: Complete responsive customer portal across all 22 `/portal*` routes with isolated `portalApiRequest` client.
4. **Verification**: Unit tests, `test/customer-portal.e2e-spec.ts` on `Optica_test`, lint, typecheck, production builds, and documentation.
