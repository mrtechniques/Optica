# Platform Database Schema (`0014_module14_saas_platform_admin`)

## Enums
- `PlatformRole`: `SUPER_ADMIN`, `PLATFORM_ADMIN`, `PLATFORM_SUPPORT`, `PLATFORM_VIEWER`
- `PlatformAdminStatus`: `ACTIVE`, `SUSPENDED`, `INVITED`
- `SupportAccessMode`: `READ_ONLY`, `LIMITED_SUPPORT`
- `SupportRequestStatus`: `PENDING`, `APPROVED`, `REJECTED`, `EXPIRED`, `TERMINATED`

## Tables Added
- `platform_administrators`
- `platform_sessions`
- `platform_invitations`
- `platform_modules`
- `organization_module_entitlements`
- `organization_status_history`
- `platform_settings`
- `platform_audit_logs`
- `platform_support_requests`
- Plus `suspended_at`, `suspended_reason`, `platform_notes` columns on `organizations`.
