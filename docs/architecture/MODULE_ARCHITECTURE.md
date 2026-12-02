# Module Architecture — OPTICA

## Backend Module Organization

```text
apps/api/src/
├── core/               # Cross-cutting SaaS platform modules (added incrementally)
│   ├── auth/           # Module 01
│   ├── organizations/  # Module 02
│   ├── branches/       # Module 02
│   ├── users/          # Module 03
│   ├── roles/          # Module 03
│   ├── permissions/    # Module 03
│   ├── subscriptions/  # SaaS entitlement & billing
│   └── audit/          # Security & financial audit trails
├── modules/            # Business domain modules (added incrementally)
│   ├── dashboard/      # Module 04
│   ├── customers/      # Module 05
│   ├── catalog/        # Module 06
│   ├── inventory/      # Module 07
│   ├── sales/          # Module 08
│   ├── clinic/         # Module 09
│   ├── orders/         # Module 10
│   ├── laboratories/   # Module 10
│   ├── purchases/      # Module 11
│   ├── suppliers/      # Module 11
│   ├── accounting/     # Module 12
│   ├── hr/             # Module 13
│   ├── reports/        # Module 14
│   └── notifications/  # Module 16
├── health/             # Module 00 liveness & readiness probes
├── common/             # Filters, interceptors, middleware, logger, guards
├── config/             # Environment validation & typed configuration
├── database/           # Prisma integration (added when DB models begin)
└── main.ts             # Application bootstrap
```

## Module Boundaries

- Directories are created **only when a module is actively implemented**.
- Each module owns its controllers, services, DTOs, tests, and domain rules.
- Cross-module interactions use explicit exported module services or domain events.
- Shared primitives and contracts live in `packages/shared`, `packages/config`, and `packages/validators`.
