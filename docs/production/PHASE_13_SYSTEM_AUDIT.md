# OPTICA — Phase 13 System Audit

## Scope
Full repository, schema, migration, backend module, frontend API client, build, and runtime integration audit across Modules 00–12 (`D:\CODES\OPTICA`).

## Findings & Resolutions

| Severity | Area | Finding | Resolution Status |
| --- | --- | --- | --- |
| **CRITICAL** | Frontend API Client (`apps/web/src/lib/api-client.ts`) | `apiRequest()` called `JSON.stringify(body)` unconditionally while `accounting-api.ts`, `notifications-api.ts`, `analytics-api.ts`, `sales-api.ts`, `clinic-api.ts`, and `spectacle-orders-api.ts` also passed `JSON.stringify(payload)`, causing double-JSON-stringified `POST`/`PATCH` payloads (`400 Bad Request`). Discovered during live Browser UAT. | **FIXED**: Updated `apiRequest` to check `typeof body === 'string' ? body : JSON.stringify(body)`; verified via `build:web` and Browser UAT re-run (0 errors). |
| **HIGH** | Accounting Concurrency (`accounting-posting.service.ts`) | Simultaneous idempotent posting calls (`Promise.all`) on the same `SalesInvoice` bypassed the initial `findUnique` check and hit PostgreSQL `P2002` (`500 Internal Server Error`) instead of `409 Conflict`. Discovered during Phase 13 concurrency E2E test. | **FIXED**: Caught `PrismaClientKnownRequestError` (`P2002`) on `accountingPostingReference.create` and threw `ConflictException` (`409`); verified in `phase13-workflows.e2e-spec.ts`. |
| **HIGH** | HTTP Security Headers (`apps/api/src/main.ts`) | API bootstrap lacked standard HTTP hardening headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Strict-Transport-Security`). | **FIXED**: Added security headers middleware in `apps/api/src/main.ts` and rebuilt API. |
| **LOW** | Frontend Lint Warnings (`accounting/` pages) | `25` unused component import warnings (`Button`, `Input`, `Select`) in `apps/web/src/app/organization/accounting/**/*.tsx`. | **FIXED**: Cleaned unused imports; `pnpm --filter web lint` now passes with `0` errors and `0` warnings. |
| **MEDIUM** | External Integrations (OAuth & Comms) | Live Google OAuth (`GOOGLE_CLIENT_ID`/`SECRET`) and live external Email/SMS/WhatsApp providers (`RESEND`, `MSG91`, `WHATSAPP_CLOUD`) are not configured with production vendor credentials in this environment. | **OPEN (LIMITATION)**: Documented as configuration prerequisites prior to live customer traffic. |
