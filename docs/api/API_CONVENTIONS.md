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
- `GET /api/v1/health/ready` — Readiness probe for configuration and PostgreSQL database connectivity.

## Module 01 Authentication & Context Endpoints

- `POST /api/v1/auth/register` — Register user, organization, default HQ branch, starter subscription, and owner role.
- `POST /api/v1/auth/login` — Authenticate with email/password, record login history, and set HTTP-only cookies.
- `GET /api/v1/auth/google/config` — Public Google OAuth availability check.
- `POST /api/v1/auth/google` — Authenticate via Google ID token or authorization code.
- `POST /api/v1/auth/refresh` — Rotate refresh token with token-family reuse detection.
- `POST /api/v1/auth/logout` — Revoke current session and clear auth cookies.
- `GET /api/v1/auth/sessions` — List active sessions for current user.
- `DELETE /api/v1/auth/sessions/:sessionId` & `POST /api/v1/auth/sessions/revoke-all` — Revoke sessions.
- `POST /api/v1/auth/forgot-password` & `POST /api/v1/auth/reset-password` — Password recovery flow.
- `POST /api/v1/auth/verify-email` — Email verification token consumption.
- `POST /api/v1/auth/invitations`, `GET /api/v1/auth/invitations/:token`, `POST /api/v1/auth/invitations/accept` — Multi-branch organization invitations.
- `GET /api/v1/auth/me` & `GET /api/v1/auth/context` — User profile, organization list, and resolved tenant/branch context.
- `POST /api/v1/auth/context/switch-branch` — Validate target branch membership/status, update `UserSession` active branch, and return updated context.

## Module 02 Organization, Branch & Employee Allocation Endpoints

- **Organizations**: `GET /api/v1/organizations/current`, `PATCH /api/v1/organizations/current`, `GET /api/v1/organizations/current/branches`, `GET /api/v1/organizations/current/members`.
- **Branches**: `GET /api/v1/branches`, `POST /api/v1/branches`, `GET /api/v1/branches/:branchId`, `PATCH /api/v1/branches/:branchId`, `PATCH /api/v1/branches/:branchId/status`, `POST /api/v1/branches/:branchId/manager`, `GET /api/v1/branches/:branchId/employees`, `GET /api/v1/branches/:branchId/context`.
- **Employees (Branch Allocation)**: `GET /api/v1/employees`, `GET /api/v1/employees/:userId/branches`, `POST /api/v1/employees/:userId/branches`, `DELETE /api/v1/employees/:userId/branches/:branchId`.

## Module 03 User, Role & Permission Management Endpoints

- **Permissions Catalogue**: `GET /api/v1/permissions` — Returns all `60` system permission keys grouped by module with metadata (`resource`, `action`, `scope`, `description`) and `RECOMMENDED_ROLE_TEMPLATES`.
- **Roles**: `GET /api/v1/roles`, `GET /api/v1/roles/:roleId`, `POST /api/v1/roles`, `PATCH /api/v1/roles/:roleId`, `POST /api/v1/roles/:roleId/duplicate`, `PATCH /api/v1/roles/:roleId/status`, `PUT /api/v1/roles/:roleId/permissions`, `DELETE /api/v1/roles/:roleId`.
- **Users & RBAC Lifecycle**: `GET /api/v1/users`, `GET /api/v1/users/:userId`, `PATCH /api/v1/users/:userId`, `POST /api/v1/users/:userId/roles`, `DELETE /api/v1/users/:userId/roles/:userRoleId`, `GET /api/v1/users/:userId/effective-permissions`, `POST /api/v1/users/:userId/suspend`, `POST /api/v1/users/:userId/reactivate`, `POST /api/v1/users/:userId/deactivate`.

## Module 04 Customer & CRM Endpoints

- **Directory & Search**: `GET /api/v1/customers`, `GET /api/v1/customers/search`, `POST /api/v1/customers/check-duplicates`.
- **Lifecycle**: `POST /api/v1/customers`, `GET /api/v1/customers/:customerId`, `PATCH /api/v1/customers/:customerId`, `PATCH /api/v1/customers/:customerId/status`.
- **Contacts & Addresses**: `GET /api/v1/customers/:customerId/addresses`, `POST /api/v1/customers/:customerId/addresses`, `PATCH /api/v1/customers/:customerId/addresses/:addressId`, `DELETE /api/v1/customers/:customerId/addresses/:addressId`, `POST /api/v1/customers/:customerId/contacts`, `DELETE /api/v1/customers/:customerId/contacts/:contactId`.
- **Activity & Internal Notes**: `GET /api/v1/customers/:customerId/activity`, `POST /api/v1/customers/:customerId/interactions`, `GET /api/v1/customers/:customerId/notes`, `POST /api/v1/customers/:customerId/notes`.
- **Tags & Consents**: `GET /api/v1/customers/tags`, `POST /api/v1/customers/tags`, `POST /api/v1/customers/:customerId/tags`, `DELETE /api/v1/customers/:customerId/tags/:tagId`, `GET /api/v1/customers/:customerId/consents`, `PATCH /api/v1/customers/:customerId/consents`.
- **Import, Export & Safe Merge**: `POST /api/v1/customers/import`, `GET /api/v1/customers/import/:jobId`, `POST /api/v1/customers/import/:jobId/confirm`, `GET /api/v1/customers/export` (formula-injection safe CSV excluding internal notes), `GET /api/v1/customers/:customerId/merge-preview`, `POST /api/v1/customers/:customerId/merge`.
- **Family Relationships, Account Holder & C/O**: `GET /api/v1/customers/:customerId/family`, `POST /api/v1/customers/:customerId/family/link`, `POST /api/v1/customers/:customerId/family/register`, `PATCH /api/v1/customers/:customerId/primary-account-holder`, `DELETE /api/v1/customers/:customerId/family/:relationshipId`.

## Module 05 Product Catalogue & Optical Inventory Endpoints

- **Categories, Brands & Manufacturers**:
  - `GET /api/v1/product-categories`, `POST /api/v1/product-categories/seed-defaults`, `POST /api/v1/product-categories`, `PATCH /api/v1/product-categories/:categoryId`
  - `GET /api/v1/brands`, `POST /api/v1/brands`, `PATCH /api/v1/brands/:brandId`, `GET /api/v1/manufacturers`, `POST /api/v1/manufacturers`, `PATCH /api/v1/manufacturers/:manufacturerId`
- **Products, Variants, Branch Pricing & CSV**:
  - `GET /api/v1/products`, `GET /api/v1/products/search`, `POST /api/v1/products`, `GET /api/v1/products/:productId`, `PATCH /api/v1/products/:productId`, `PATCH /api/v1/products/:productId/status`
  - `GET /api/v1/products/:productId/variants`, `POST /api/v1/products/:productId/variants`, `PATCH /api/v1/products/:productId/variants/:variantId`, `GET /api/v1/products/variants/:variantId`, `PUT /api/v1/products/variants/:variantId/branch-price`
  - `POST /api/v1/products/import`, `GET /api/v1/products/import/:jobId`, `POST /api/v1/products/import/:jobId/confirm`, `GET /api/v1/products/export`
- **Branch Inventory, Ledger, Batches, Transfers & Valuation**:
  - `GET /api/v1/inventory`, `GET /api/v1/inventory/summary`, `GET /api/v1/inventory/:variantId`, `POST /api/v1/inventory/opening-stock`, `GET /api/v1/inventory/low-stock`, `GET /api/v1/inventory/valuation`
  - `GET /api/v1/inventory/adjustments`, `POST /api/v1/inventory/adjustments`, `GET /api/v1/inventory/movements`
  - `GET /api/v1/inventory/batches`, `POST /api/v1/inventory/batches`, `GET /api/v1/inventory/expiring`
  - `GET /api/v1/inventory/transfers`, `POST /api/v1/inventory/transfers`, `GET /api/v1/inventory/transfers/:transferId`, `PATCH /api/v1/inventory/transfers/:transferId`, `POST /api/v1/inventory/transfers/:transferId/submit`, `POST /api/v1/inventory/transfers/:transferId/approve`, `POST /api/v1/inventory/transfers/:transferId/dispatch`, `POST /api/v1/inventory/transfers/:transferId/receive`, `POST /api/v1/inventory/transfers/:transferId/cancel`

## Cookie & CORS Security Conventions

- Browser auth tokens are issued as `HttpOnly` cookies (`optica_access_token`, `optica_refresh_token`) alongside explicit CORS origin allowlisting (`CORS_ORIGINS`, `credentials: true`).
- Startup validation rejects `COOKIE_SAME_SITE=none` unless `COOKIE_SECURE=true`.
- Sensitive password hashes and raw reset/verification/invitation tokens are never logged or persisted in plaintext; raw invitation tokens are never returned in `staging` or `production`.


## Module 06 Suppliers & Procurement Endpoints

- **Suppliers**:
  - `GET /api/v1/suppliers`, `GET /api/v1/suppliers/summary`, `POST /api/v1/suppliers`, `GET /api/v1/suppliers/:id`, `PATCH /api/v1/suppliers/:id`, `PATCH /api/v1/suppliers/:id/status`, `DELETE /api/v1/suppliers/:id`
  - `GET/POST /api/v1/suppliers/:id/contacts`, `PATCH/DELETE /api/v1/suppliers/:id/contacts/:contactId`
  - `GET/POST /api/v1/suppliers/:id/addresses`, `PATCH/DELETE /api/v1/suppliers/:id/addresses/:addressId`
  - `GET/POST /api/v1/suppliers/:id/products`, `PATCH /api/v1/suppliers/:id/products/:mappingId`
  - `POST /api/v1/suppliers/:id/documents`, `GET /api/v1/suppliers/:id/purchase-history`
- **Purchase Orders & Approvals**:
  - `GET /api/v1/procurement/dashboard`, `GET/POST /api/v1/procurement/purchase-orders`, `GET/PATCH /api/v1/procurement/purchase-orders/:id`
  - `POST /api/v1/procurement/purchase-orders/:id/submit`, `POST .../approve`, `POST .../reject`, `POST .../reopen`, `POST .../cancel`, `POST .../close`, `GET .../history`
- **Goods Received Notes (GRN)**:
  - `GET/POST /api/v1/procurement/grn`, `GET /api/v1/procurement/grn/:id`, `POST .../submit`, `POST .../accept`, `POST .../reject`
- **Purchase Returns**:
  - `GET/POST /api/v1/procurement/returns`, `GET /api/v1/procurement/returns/:id`, `POST .../submit`, `POST .../approve`, `POST .../reject`, `POST .../dispatch`, `POST .../confirm`
- **Supplier Invoices & Accounting Handoff**:
  - `GET/POST /api/v1/procurement/invoices`, `GET /api/v1/procurement/invoices/accounting-feed`, `GET/PATCH /api/v1/procurement/invoices/:id`, `POST .../verify`, `POST .../dispute`
