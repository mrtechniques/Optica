# OPTICA — Phase 13 Security Audit

## Verified Controls
1. **Multi-Tenant & Multi-Branch Isolation**:
   - All tenant-owned queries scope by `ctx.organizationId` and enforce branch access via `TenantContextService` / `resolveAuthorizedBranchIds`.
   - Cross-tenant E2E isolation verified across Modules 01–12 (including `accounting.e2e-spec.ts`, `notifications.e2e-spec.ts`, `analytics.e2e-spec.ts`).
2. **Authentication & Sessions**:
   - `scrypt` password hashing, HTTP-only refresh token cookies, refresh token rotation/reuse detection, and `env.validation.ts` enforcing `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` in `production`.
3. **HTTP Hardening & Validation**:
   - Global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
   - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security` in `production`).
   - `SWAGGER_ENABLED` defaults to `false` in `production`.
4. **Data Privacy & Secret Protection**:
   - Provider credentials in `NotificationProviderConfig` are encrypted at rest with AES-256-GCM (`notification-crypto.util.ts`) and redacted from API responses (`hasCredentials: boolean`).
   - Webhooks verify HMAC-SHA256 signatures using `crypto.timingSafeEqual` and reject replays via `@@unique([providerAdapter, providerEventId])`.
   - Analytics clinic endpoints expose only aggregate operational counts; prescription & medical history are excluded.
   - Custom Report Builder enforces a strict per-category column allowlist (`ALLOWED_COLUMNS_BY_CATEGORY`), preventing arbitrary SQL.
