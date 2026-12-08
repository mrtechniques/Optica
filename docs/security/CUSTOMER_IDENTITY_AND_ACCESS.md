# Customer Identity & Access (Module 16)

- **Isolated Identity**: `CustomerPortalAccount` + `CustomerPortalSession` (with HttpOnly `optica_portal_refresh` cookie and short-lived `tokenScope: 'PORTAL'` JWTs).
- **Explicit Organization Linking**: `CustomerPortalLink` binds `(portalAccountId, organizationId, customerId)` strictly via verified invitations (`CustomerPortalInvitation`), preventing phone/email-based account takeover or cross-tenant leakage.
- **Scoped Guards**: `CustomerPortalAuthGuard` & `CustomerPortalPermissionsGuard` enforce `17` `portal.*` permissions (`PORTAL_PERMISSIONS` in `@optica/shared`) and reject staff/platform tokens (`401`).
