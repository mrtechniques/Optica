# Module Status — OPTICA

Status states: `Planned` | `In progress` | `Implemented` | `Tested` | `Verified`

| Module | Name | Status | Notes |
| --- | --- | --- | --- |
| Module 00 | Platform Foundation | Verified | Monorepo, Next.js web, NestJS API (`:4000`, `/api/v1`), Swagger, structured JSON logging, global error envelope, health checks, Docker dev infra, multi-tenant/multi-branch architecture & DB design docs, shared context header/type contracts. |
| Module 01 | Authentication & Security | Verified | DB verified against PostgreSQL 18.4 (`Optica`): `0001_init_multi_tenant_foundation` recorded applied in `_prisma_migrations`, 18 domain/security tables (12 foundational + 6 operational security) + `_prisma_migrations`, 28 FKs, 37 unique indexes (including `user_roles_org_wide_unique_idx` & `user_roles_branch_scoped_unique_idx`), 26 lookup/composite indexes, and empty schema diff vs `schema.prisma`. Typecheck, lint, 21 unit tests, 3 PostgreSQL E2E/isolation tests, `nest build`, and `next build` all passed. |
| Module 02 | Organization & Branch Management | Planned | Tenant creation, owners, GST/FY config, unlimited branch creation governed by subscription plans, branch switching. |
| Module 03 | User, Role & Permission Management | Planned | Multi-role RBAC, branch-scoped staff duties, `UserBranch` multi-branch access, role-based navigation. |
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
