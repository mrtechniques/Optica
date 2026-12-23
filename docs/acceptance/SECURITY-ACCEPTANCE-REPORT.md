# OPTICA — System-Wide Security Acceptance Report

**Date:** 2026-12-23  
**Classification:** **PASS** (for application-layer controls verified by code & E2E tests)

---

## 1. Verified Security Controls

1. **Tenant & Platform Token Isolation:**
   - `PlatformAuthGuard` rejects tenant/non-platform JWTs (`401 Unauthorized`).
   - Tenant `JwtAuthGuard` rejects platform JWTs (`401 Unauthorized`) and customer portal JWTs (`401 Unauthorized`).
   - Verified in `platform.e2e-spec.ts`, `auth-multi-tenant.e2e-spec.ts`, and `system-wide-acceptance.e2e-spec.ts`.
2. **Multi-Tenant & Multi-Branch Isolation:**
   - Organization-owned queries scope strictly by `organizationId` from validated `FullTenantContext`.
   - Branch-scoped operations enforce `authorizedBranchIds`; unauthorized branch requests return `403 Forbidden` (verified in `analytics-reconciliation.e2e-spec.ts`, `billing-accounting-enhancements.e2e-spec.ts`, and `org-branch-management.e2e-spec.ts`).
3. **Clinical & Financial Permission Boundaries:**
   - Clinical documents require `clinic.view_patient_clinical`; prescription creators/basic viewers cannot access restricted clinical files (`documents-security-remediation.e2e-spec.ts`).
   - Sensitive financial & staff performance analytics are masked (`null` / `0`) without `analytics.view_sensitive_financial_metrics` / `analytics.view_staff_performance`.
   - Shop expense approvals enforce separation of duties (`createdById !== approvedById` for non-owners, `403 Forbidden`).
   - Credit limit/block overrides require `sales.override_credit_limit` + mandatory `creditOverrideReason`.
   - Anonymous credit sales are rejected (`400 Bad Request`).
4. **Scoped Platform Support Access:**
   - `GET /api/v1/platform/support-access/requests/:id/inspect` enforces `APPROVED` status, expiry, and `TERMINATED` revocation (`403 Forbidden`), excludes clinical/patient/document content, and logs `PLATFORM_SUPPORT_ACCESS_USED`.
5. **Document & Export Security:**
   - Malware scanning (ClamAV `ClamavScannerAdapter`), OOXML ZIP validation with concurrency semaphore, legal holds, two-person purge approval, formula-injection sanitization (`'=...`), and 24-hour analytics export expiration (`410 Gone`).

---

## 2. Security Remediation Applied During This Audit
- Fixed unhandled `P2002` Prisma error in `MarketingCouponsReferralsService.qualifyingSaleId` (`apps/api/src/modules/marketing/marketing-coupons-referrals.service.ts`) to return explicit `409 ConflictException` instead of leaking a `500` error.
