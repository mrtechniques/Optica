# OPTICA — Module 14: SaaS Platform Administration — Architecture Audit (Stage 1)

## 1. Existing Architecture Findings
- **Identity & Auth**: `apps/api/src/core/auth/` issues organization-scoped JWTs (`JwtAuthGuard`, `OrganizationContextGuard`, `BranchContextGuard`, `PermissionsGuard`, `ModuleActivationGuard` registered globally). `User.isSuperAdmin` exists as a boolean flag on `users`, which previously bypassed organization guards when set.
- **Organization & Lifecycle**: `Organization` already has `OrganizationStatus` (`ACTIVE`, `INACTIVE`, `SUSPENDED`, `ARCHIVED`), `Subscription` / `SubscriptionPlan`, and `ModuleActivation` (`@@unique([organizationId, moduleKey])`).
- **Module Catalogue**: `packages/shared/src/constants/platform.ts` defines `OPTICA_MODULE_KEYS` (`22` module keys across Core and Business Modules 00–12).
- **Health**: `HealthModule` (`/api/v1/health`, `/api/v1/health/ready`) checks API + PostgreSQL connectivity.

## 2. Architectural Decisions for Module 14
1. **Strict Identity Separation**: Introduce `PlatformAdministrator`, `PlatformSession`, and `PlatformInvitation` separate from `User` and `OrganizationMembership`/`Role`. Platform tokens carry `tokenScope: 'PLATFORM'` and are validated exclusively by `PlatformAuthGuard`, `PlatformRolesGuard`, and `PlatformPermissionsGuard` (`@Public()` bypasses org-level global guards so org tokens cannot authenticate to `/api/v1/platform/*`).
2. **Hybrid Module Activation Integration**: Add `PlatformModule` (catalogue) and `OrganizationModuleEntitlement` (org-level grant/revoke). Existing `ModuleActivation` remains the organization owner's activation layer, while `ModuleActivationGuard` and `PlatformEntitlementsService` preserve non-destructive deactivation.
3. **Controlled Tenant Support Access**: Add `PlatformSupportRequest` (`PENDING` -> `APPROVED`/`REJECTED` -> `EXPIRED`/`TERMINATED`) with mandatory reason, `READ_ONLY`/`LIMITED_SUPPORT` modes, explicit scopes, time-limited expiration, and full audit trail (`PlatformAuditLog`).
4. **No Duplicate Business Analytics or Billing**: Platform analytics aggregate only privacy-safe SaaS metadata (org counts, branch counts, module adoption). Subscription billing/payments remain deferred to Module 15.
