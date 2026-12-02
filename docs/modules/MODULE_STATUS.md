# Module Status — OPTICA

Status states: `Planned` | `In progress` | `Implemented` | `Tested` | `Verified`

| Module | Name | Status | Notes |
| --- | --- | --- | --- |
| Module 00 | Platform Foundation | Verified | Monorepo, Next.js web, NestJS API (`:4000`, `/api/v1`), Swagger, structured JSON logging, global error envelope, health checks, Docker dev infra, multi-tenant/multi-branch architecture & DB design docs, shared context header/type contracts. |
| Module 01 | Authentication & Security | Verified | Final verification complete on PostgreSQL 18.4: `Optica` & isolated `Optica_test` both have `0001_init_multi_tenant_foundation` applied (`19` public tables: `12` foundational + `6` security + `_prisma_migrations`, `28` FKs, `37` unique indexes including both `user_roles` partial unique indexes, `26` non-unique indexes, zero schema drift). Verified `22` unit tests, full real-DB E2E suite on `Optica_test` (auth, scrypt hashing, HTTP-only cookies, refresh rotation/reuse detection, session revocation, revoke-all, password reset, email verification, invitations, multi-branch limits, duplicate code rejection, owner/manager/staff branch access, cross-tenant/cross-branch/inactive org & branch rejection), CORS, `nest build`, `next build`, and live routes. Google OAuth live sign-in callback remains unexercised against live Google servers until `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are configured. |
| Module 02 | Organization & Branch Management | Verified | Prisma migration `0002_module02_org_branch_management` applied to `Optica` & `Optica_test`; organization profile & GST/non-GST settings, full branch lifecycle & manager assignment, multi-branch employee allocation, secure branch switching (`POST /auth/context/switch-branch`), subscription-driven branch limits, unified `WorkspaceShell` + all 7 `/organization*` Next.js pages, 28 passing unit tests (9 suites), and 4 passing PostgreSQL E2E suites/tests (including Module 02 E2E on `Optica_test`). |
| Module 03 | User, Role & Permission Management | Verified | Prisma migration `0003_module03_users_roles_permissions` applied to `Optica` & `Optica_test` (`RoleScope` enum, `Role.scope`/`isActive`/`createdById`/`deletedAt`, `OrganizationMembership.suspendedAt`/`suspendedById`/`suspensionReason`); central `PERMISSION_CATALOGUE` (`60` granular permissions) & `RECOMMENDED_ROLE_TEMPLATES`; `PermissionsController`, `RolesController`, `UsersController` & centralized `PermissionResolverService` (two-level org + branch role aggregation, system/OWNER protection, delegation escalation check, effective permission breakdown, immediate session revocation on suspend/deactivate); `/organization/employees*`, `/organization/roles*`, `/organization/permissions` UI; `38` passing unit tests (`13` suites) and `4` passing PostgreSQL E2E suites (`5` tests on `Optica_test`). |
| Module 04 | Dashboard | Planned | Role-, permission-, and branch-aware consolidated & branch dashboards. |
| Module 05 | Customer Management | Planned | Org-shared customer profiles, loyalty, balances, purchase & Rx history. |
| Module 06 | Product Catalog | Planned | Org-shared frames, lenses, contact lenses, services, variants, GST. |
| Module 07 | Inventory | Planned | Branch-specific stock, inter-branch stock transfers, controlled receiving, batch/expiry, valuation. |
| Module 08 | Sales & POS | Planned | Branch-scoped fast billing, GST/non-GST, split payments, returns, consolidated sales. |
| Module 09 | Clinic | Planned | Branch-scoped eye exams, refraction, prescriptions, appointments. |
| Module 10 | Orders & Laboratories | Planned | Branch-scoped spectacle/lab orders, QC, delivery tracking. |
| Module 11 | Purchases & Suppliers | Planned | Org-shared suppliers, branch/org POs, GRN, purchase invoices, payments. |
| Module 12 | Accounting & Finance | Planned | Centralized double-entry Tally-inspired books, branch cost centres, consolidated statements, GST. |
| Module 13 | HR & Payroll | Planned | Multi-branch employees, attendance, leave, salary, payroll. |
| Module 14 | Reports & Analytics | Planned | Consolidated & branch comparisons, sales, inventory, GST, P&L. |
| Module 15 | Customer Portal | Planned | Customer self-service portal. |
| Module 16 | Notifications & Integrations | Planned | Email, SMS, WhatsApp, in-app alerts. |
