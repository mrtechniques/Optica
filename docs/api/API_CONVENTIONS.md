# API Conventions — OPTICA

## Base URL & Versioning

- Global prefix: `/api/v1`
- Default local API port: `4000` (`http://localhost:4000/api/v1`)
- Swagger / OpenAPI UI: `http://localhost:4000/api/docs` (enabled in non-production or when `SWAGGER_ENABLED=true`)

## Request Correlation

- Every HTTP request is assigned a correlation ID (`X-Request-Id`).
- Clients may supply `X-Request-Id` (up to 128 characters); otherwise the API generates a UUID v4.
- `X-Request-Id` is returned on all responses and included in structured logs and response envelopes.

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
