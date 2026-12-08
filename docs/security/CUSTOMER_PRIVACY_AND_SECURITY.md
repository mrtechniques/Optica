# Customer Privacy & Security (Module 16)

- **Clinical vs Financial Separation**: `CustomerPortalAccessService.getAuthorizedPatientIds()` grants access ONLY to `Patient.customerId === customerId` or active, non-expired `PatientRepresentative` links (`isAuthorizedRepresentative: true`).
- **Payer Isolation**: Being `payerCustomerId` on a `SpectacleOrder` or `Sale` grants financial/order tracking visibility ONLY — never clinical `Prescription` or `ClinicalDocument` access.
- **Data Minimization**: `internalNotes`, supplier/lab costs, and `AccountingVoucher` records are never exposed through portal APIs.
