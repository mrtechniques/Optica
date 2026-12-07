# Platform Security & RBAC (Module 14)

## Identity Isolation
- Platform administrators authenticate against `platform_administrators` and `platform_sessions` using `PlatformAuthService` and `PlatformAuthGuard`.
- Global tenant `APP_GUARD`s (`JwtAuthGuard`, `OrganizationContextGuard`, `BranchContextGuard`, `ModuleActivationGuard`, `PermissionsGuard`) are bypassed on `PlatformController` via `@Public()`, and replaced by `@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)`.
- Tenant JWTs (`tokenScope !== 'PLATFORM'`) are unconditionally rejected with `401 Unauthorized` on `/api/v1/platform/*`.

## Roles & Permissions (`@optica/shared`)
- `SUPER_ADMIN`: Full platform control (`ALL_PLATFORM_PERMISSIONS`). Protected against self-suspension and final-admin demotion/suspension.
- `PLATFORM_ADMIN`: Tenant lifecycle, entitlements, support approvals, analytics, and audit visibility.
- `PLATFORM_SUPPORT`: Read-only org/module/health/audit access + support request creation and termination.
- `PLATFORM_VIEWER`: Read-only dashboard, organizations, modules, health, and analytics.
