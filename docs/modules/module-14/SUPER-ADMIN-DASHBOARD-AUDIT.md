# OPTICA — Module 14 Super Admin Dashboard & Platform Administration Audit

**Date:** 2026-12-21  
**Scope:** Module 14 Backend (`apps/api/src/modules/platform/`), Frontend (`apps/web/src/app/platform/`, `apps/web/src/components/platform/platform-shell.tsx`, `apps/web/src/lib/platform-api.ts`), Tests (`apps/api/test/platform.e2e-spec.ts`, `platform-engine.spec.ts`)

---

## 1. Feature Classification Matrix

| Area | Backend | Frontend | Classification | Notes |
|---|---|---|---|---|
| **Platform Authentication** (bootstrap, login, refresh, logout, invite accept, session revocation, JWT scope isolation) | `PlatformAuthService`, `PlatformAuthGuard`, `PlatformRolesGuard`, `PlatformPermissionsGuard` | `platform/login/page.tsx`, `platform-shell.tsx`, `platform-api.ts` | **3. Partially integrated** | Backend token/session isolation is complete. Frontend `platformApiRequest` lacks automatic `/platform/auth/refresh` retry on `401`, and `PlatformShell` does not filter nav items by `admin.permissions`. |
| **Dashboard Overview** | `PlatformAnalyticsService.getDashboardSummary()` | `platform/dashboard/page.tsx` | **3. Partially integrated** | Missing subscription counts (`TRIAL`, `ACTIVE`, `EXPIRED`, expiring soon), `enabledPlatformModules`, `documentStorage` totals, and `backgroundJobFailures` in summary & UI. |
| **Organization Management** (directory, provisioning, suspend/reactivate, status history, module entitlements) | `PlatformOrganizationsService` | `platform/organizations/page.tsx`, `[organizationId]/page.tsx`, `modules/page.tsx` | **1. Complete and integrated** | Reuses `PlatformOrganizationsService` provisioning (org + HQ branch + owner). |
| **Subscription & Billing (Module 15)** | Module 15 `SubscriptionsModule` | `platform/subscriptions/*` (9 pages) | **1. Complete and integrated** | Plans, invoices, payments, refunds, analytics, settings all integrated. |
| **Platform Module Management** (global toggle, core protection, org entitlements) | `PlatformModulesService` | `platform/modules/page.tsx`, `organizations/[organizationId]/modules/page.tsx` | **1. Complete and integrated** | Hybrid activation model & core module protection intact. |
| **Platform Admin Management** (directory, invite, role change, suspend/reactivate, final `SUPER_ADMIN` protection, session revoke) | `PlatformAdminsService` | `platform/administrators/page.tsx`, `[id]/page.tsx` | **1. Complete and integrated** | Final active `SUPER_ADMIN` protection enforced in backend. |
| **Platform Audit Logs** | `PlatformAuditService` | `platform/audit-logs/page.tsx` | **1. Complete and integrated** | Read-only immutable log viewer with filters. |
| **System Health** | `PlatformHealthService` | `platform/system-health/page.tsx` | **3. Partially integrated** | Backend lacks `storage` (`DocumentStorageUsage` + provider config) and explicit `backup` (`NOT_CONFIGURED`) fields; frontend does not render BullMQ queue health, storage, or backup status. |
| **Platform Settings** | `PlatformSettingsService` | `platform/settings/page.tsx` | **1. Complete and integrated** | Persists & audits platform/security settings. |
| **Support Access & `LIMITED_SUPPORT`** | `PlatformSupportService` | `platform/support-access/page.tsx` | **5. Implemented but security or testing concerns remain** | Lifecycle (`PENDING`/`APPROVED`/`REJECTED`/`TERMINATED`/`EXPIRED`) exists, but no backend scoped inspection endpoint enforces `READ_ONLY`/`LIMITED_SUPPORT`, expiry/revocation on use, clinical data exclusion, or per-use audit logging. |

---

## 2. Existing APIs & Components Reused
- `PlatformController` (`/api/v1/platform/*`), `PlatformAuthGuard`, `PlatformPermissionsGuard`, `PlatformRolesGuard`.
- `PlatformShell` (`apps/web/src/components/platform/platform-shell.tsx`) and `platformApiRequest` (`apps/web/src/lib/platform-api.ts`).
- Module 15 `/platform/subscriptions/*` pages and `DocumentStorageUsage` / `QueueHealthService`.

---

## 3. Remediation Plan (No Schema Migration Required)
All required enhancements can be built cleanly on existing Prisma models (`PlatformAdministrator`, `PlatformSession`, `PlatformSupportRequest`, `PlatformAuditLog`, `Subscription`, `DocumentStorageUsage`, `PlatformModule`, `DataImportJob`, `DataExportJob`, `Notification`):
1. **Backend (`PlatformAnalyticsService`):** Extend `getDashboardSummary()` with subscription counts (`trial`, `active`, `expired`, `expiringSoon`), `enabledPlatformModules`, `documentStorage` (`usedBytes`, `fileCount`), and `backgroundJobFailures` (24h failed notifications + report/import/export jobs).
2. **Backend (`PlatformHealthService`):** Add `storage` (provider config + `DocumentStorageUsage` aggregate) and `backup` (`status: 'NOT_CONFIGURED'`, `lastSuccessfulBackupAt: null`, `note`) so unconfigured infrastructure is never reported as healthy.
3. **Backend (`PlatformSupportService` + `PlatformController`):** Add `GET /platform/support-access/requests/:id/inspect` enforcing:
   - `status === 'APPROVED'`, `terminatedAt === null`, `expiresAt > now` (auto-expiring stale sessions).
   - Strictly read-only organization metadata (name, status, branches, subscription, enabled modules, storage usage) — **never** exposing `Patient`, `Prescription`, `ClinicalEncounter`, `ClinicalDocument`, or tenant `Document` contents.
   - Immutable `PlatformAuditLog` (`PLATFORM_SUPPORT_ACCESS_USED`) on every inspection.
4. **Frontend (`platform-api.ts`, `platform-shell.tsx`, `dashboard/page.tsx`, `system-health/page.tsx`, `support-access/page.tsx`):**
   - Automatic token refresh on `401` in `platformApiRequest`.
   - Permission-filtered navigation in `PlatformShell`.
   - Display new dashboard metrics, system health storage/queues/backup `NOT CONFIGURED` card, and scoped support inspection modal.
5. **Tests:** Extend `apps/api/test/platform.e2e-spec.ts` to cover support inspection expiry/revocation/clinical exclusion, enriched dashboard/health fields, refresh/revocation, and audit immutability.
