# Module Architecture — OPTICA

## Backend Module Organization

```text
apps/api/src/
├── core/               # Cross-cutting SaaS platform modules (added incrementally)
│   ├── auth/           # Module 01: Auth, sessions, tokens, login history
│   ├── organizations/  # Module 02: Tenants, owners, memberships, settings
│   ├── branches/       # Module 02: Multi-branch management & branch switching
│   ├── users/          # Module 03: Users & multi-branch staff assignments
│   ├── roles/          # Module 03: Custom roles (org-wide & branch-scoped)
│   ├── permissions/    # Module 03: Permission catalog & branch-aware RBAC guards
│   ├── subscriptions/  # Plans, tenant subscriptions, branch quotas, module entitlements
│   └── audit/          # Security, tenant/branch access, and financial audit logs
├── modules/            # Business domain modules (added incrementally)
│   ├── dashboard/      # Module 04: Consolidated & branch-scoped widgets
│   ├── customers/      # Module 05: Org-shared customer master + branch activity
│   ├── catalog/        # Module 06: Org-shared product & service catalog
│   ├── inventory/      # Module 07: Branch-scoped stock, transfers & receiving
│   ├── sales/          # Module 08: Branch-scoped POS & consolidated sales
│   ├── clinic/         # Module 09: Branch-scoped eye exams & prescriptions
│   ├── orders/         # Module 10: Branch-scoped spectacle/lab orders
│   ├── laboratories/   # Module 10: Outsourced lab tracking
│   ├── purchases/      # Module 11: Branch/org procurement & GRN
│   ├── suppliers/      # Module 11: Supplier management
│   ├── accounting/     # Module 12: Centralized double-entry books + branch cost centres
│   ├── hr/             # Module 13: Multi-branch staff, attendance & payroll
│   ├── reports/        # Module 14: Consolidated & branch comparison reports
│   └── notifications/  # Module 16: Email, SMS, WhatsApp & in-app alerts
├── health/             # Module 00 liveness & readiness probes
├── common/             # Filters, interceptors, middleware, logger, tenant/branch guards
├── config/             # Environment validation & typed configuration
├── database/           # Prisma ORM module & tenant/branch query helpers
└── main.ts             # Application bootstrap
```

## Entity Scoping Across Modules

| Scope Level | Examples |
| --- | --- |
| **Platform** | `SubscriptionPlan`, system permissions, global module definitions |
| **Organization (Shared across branches)** | `Organization`, `OrganizationMembership`, `OrganizationOwner`, `Subscription`, `ModuleActivation`, `Role`, `Catalog` products/variants, `Customer` master profiles, `Chart of Accounts` & tax rules |
| **Branch (Isolated per physical/operational branch)** | `Branch`, `UserBranch`, branch-scoped `UserRole`, `Inventory` stock balances, `StockTransfer` (source → destination), `Sales` invoices, `Clinic` exams, `Orders`, `Accounting` branch cost-centre dimensions |

## Module Boundaries

- Directories are created **only when a module is actively implemented**.
- Each module owns its controllers, services, DTOs, tests, and domain rules.
- Cross-module interactions use explicit exported module services or domain events.
- Internal inter-branch inventory transfers emit controlled domain/accounting events that adjust branch inventory valuation dimensions without generating duplicate sales revenue or purchase expenses.
- Shared primitives and contracts live in `packages/shared`, `packages/config`, and `packages/validators`.
