# API Conventions — OPTICA

## Base URL & Versioning

- Global prefix: `/api/v1`
- Default local API port: `4000` (`http://localhost:4000/api/v1`)
- Swagger / OpenAPI UI: `http://localhost:4000/api/docs` (enabled in non-production or when `SWAGGER_ENABLED=true`)

## Standard Context & Correlation Headers

| Header | Purpose | Validation |
| --- | --- | --- |
| `X-Request-Id` | End-to-end request correlation ID | Optional from client (<= 128 chars); server generates UUID v4 if absent and echoes on response |
| `X-Organization-Id` | Target organization / tenant context | Never trusted blindly; validated server-side against active `OrganizationMembership` |
| `X-Branch-Id` | Target branch context for branch-scoped operations | Never trusted blindly; validated server-side against `OrganizationOwner` or `UserBranch` access for the active organization |

Shared header names and context types are defined in `@optica/shared` (`CONTEXT_HEADERS`, `ResolvedTenantContext`).

## Tenant, Branch & Permission Enforcement Order

Every authenticated endpoint executes centralized guards in strict order:
1. Authentication guard verifies user identity & active session.
2. Tenant context resolver verifies active `OrganizationMembership` and active `Organization`.
3. Branch context resolver (for branch-scoped or branch-filtered endpoints) verifies `X-Branch-Id` belongs to the active organization, the branch is active, and the user is either an `OrganizationOwner` or assigned via `UserBranch`.
4. Module activation guard verifies the requested module is enabled at platform, subscription, and organization levels.
5. Permission guard verifies the user holds the required permission within the resolved organization/branch scope.

## Standard Success Envelope

All successful JSON responses are wrapped via `ResponseInterceptor`:

```json
{
  "success": true,
  "data": {},
  "timestamp": "2026-12-03T00:00:00.000Z",
  "requestId": "uuid"
}
```

Paginated endpoints will include `meta` (`page`, `limit`, `total`, `totalPages`).

## Standard Error Envelope

All errors are caught by `AllExceptionsFilter` and formatted uniformly:

```json
{
  "success": false,
  "error": {
    "code": "BAD_REQUEST",
    "message": "Request validation failed",
    "statusCode": 400,
    "details": [{ "message": "..." }]
  },
  "timestamp": "2026-12-03T00:00:00.000Z",
  "path": "/api/v1/...",
  "requestId": "uuid"
}
```

- Internal 5xx exceptions never expose stack traces or raw database details to clients.

## Validation

- Global `ValidationPipe` enforces `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`.
- Environment variables are validated on startup via Zod (`src/config/env.validation.ts`).

## Health Endpoints

- `GET /api/v1/health` — Liveness probe returning service status, version, environment, and uptime.
- `GET /api/v1/health/ready` — Readiness probe for configuration and future dependency checks.
