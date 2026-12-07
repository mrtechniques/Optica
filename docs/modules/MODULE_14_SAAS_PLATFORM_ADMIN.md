# Module 14 — SaaS Platform Administration

## Overview
Module 14 implements OPTICA's isolated SaaS Control Plane (`/api/v1/platform/*` and `/platform/*`) for platform operators (`SUPER_ADMIN`, `PLATFORM_ADMIN`, `PLATFORM_SUPPORT`, `PLATFORM_VIEWER`), strictly separated from organization tenant roles (`OWNER`, `MANAGER`, `STAFF`).

## Implemented Capabilities
1. **Isolated Platform Auth & RBAC (`apps/api/src/modules/platform/`)**
   - Separate `PlatformAdministrator`, `PlatformSession`, and `PlatformInvitation` models.
   - `PlatformAuthGuard`, `PlatformRolesGuard`, and `PlatformPermissionsGuard` enforcing `tokenScope: 'PLATFORM'` and `type: 'platform_access'`.
   - One-time `POST /api/v1/platform/auth/bootstrap` gated by `PLATFORM_BOOTSTRAP_SECRET` when zero platform administrators exist.
   - Scrypt password hashing + timing-safe verification + SHA-256 opaque refresh/invite tokens + session revocation.
2. **Tenant Organization Lifecycle (`PlatformOrganizationsService`)**
   - Directory search & status filter, detail inspection, organization + primary branch + `OWNER` provisioning, metadata updates, and non-destructive `suspend` / `reactivate` with mandatory audit reasons and `OrganizationStatusHistory`.
3. **Platform Administrators (`PlatformAdminsService`)**
   - Admin listing, invitation flow, role & custom permission assignment, suspension, reactivation, and immediate session revocation, while protecting the final active `SUPER_ADMIN`.
4. **Module Catalogue & Hybrid Entitlements (`PlatformModulesService`)**
   - Auto-seeded 22-module catalogue matching `OPTICA_MODULE_KEYS`.
   - Global module toggle (`isActiveGlobally`) and per-tenant entitlement `grant`/`revoke` synchronized with `ModuleActivation` without deleting tenant data (core modules protected from revocation).
5. **Settings, Health, Audit Logs & Support Access**
   - Global `PlatformSettings` (`maintenanceMode`, `defaultTrialDays`, `supportSessionMaxMin`, `allowSelfOnboarding`).
   - Live `PlatformHealthService` telemetry (API, PostgreSQL 18 latency & `_prisma_migrations`, Redis `PING`, notification/report failure counts).
   - Append-only `PlatformAuditLog` trail for all mutations and auth events.
   - Time-limited `PlatformSupportRequest` workflow (`READ_ONLY` / `LIMITED_SUPPORT`: request -> approve/reject -> terminate/expire).
6. **Isolated Frontend Workspace (`apps/web/src/app/platform/`)**
   - Separate `platformApiRequest` client (`optica.platformAccessToken`) and `PlatformShell` across 14 Next.js routes.
