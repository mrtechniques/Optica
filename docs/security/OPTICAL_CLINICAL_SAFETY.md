# Optical Clinical Safety & Governance

- **Assistance-Only Guarantee**: Every calculation, lens compatibility check, and order validation response includes `isAssistanceOnly: true` and `CLINICAL_ASSISTANCE_DISCLAIMER`.
- **No Auto-Prescribing**: Module 18 never mutates or creates `Prescription` or `RefractionRecord` rows automatically.
- **Tenant Isolation**: Calculation history (`OpticalCalculationRecord`) and order validations are strictly scoped to `organizationId` and guarded by `@RequirePermissions(OPTICA_PERMISSIONS.OPTICAL_TOOLS_*)`.
- **Clinical Sign-Off**: Formula outputs are verified against deterministic unit tests and E2E tests; formal optometrist/clinical sign-off remains a separate operational gate prior to clinical reliance.
