# Development Guide — OPTICA

## Prerequisites

- Node.js 22+ (tested on Node v24.13.0)
- `pnpm` `10.0.0`
- Git
- Docker & Docker Compose (optional for Module 00; required when database/cache modules are enabled)

## Workspace Setup

1. Install dependencies from the repository root:
   ```powershell
   pnpm install
   ```
2. Build shared internal packages (`@optica/shared`, `@optica/config`, `@optica/validators`):
   ```powershell
   pnpm build:packages
   ```
3. Copy environment templates when customizing local values:
   ```powershell
   Copy-Item .env.example .env
   ```

## Common Commands

| Task | Command |
| --- | --- |
| Start API in watch mode | `pnpm dev:api` |
| Start Web in dev mode | `pnpm dev:web` |
| Build all packages and apps | `pnpm build` |
| Lint API and Web | `pnpm lint` |
| Typecheck all workspace projects | `pnpm typecheck` |
| Run API unit tests | `pnpm test:api` |
| Run API E2E tests | `pnpm test:e2e` |

## Local Infrastructure (PostgreSQL & Redis)

Start local PostgreSQL 16 and Redis 7 bound strictly to `127.0.0.1`:

```powershell
docker compose up -d
```

Stop services:

```powershell
docker compose down
```

## Mandatory Multi-Tenant & Multi-Branch Verification Matrix

Every domain implementation must include automated integration/unit coverage for the foundational isolation and scalability invariants mapped to its module:

| Verification Scenario | Target Module(s) |
| --- | --- |
| One organization creating multiple branches | Module 02 (Organizations & Branches) |
| Subscription-based branch limits (plan quotas, no hardcoded limit) | Module 02 / Subscriptions |
| One owner accessing all authorized branches | Module 01–03 |
| Manager accessing only assigned branches (`UserBranch`) | Module 03 |
| Staff working across multiple authorized branches & per-branch permissions | Module 03 |
| Cross-tenant access rejection (`403 Forbidden`) | Module 01–03 + all domain modules |
| Cross-branch access rejection (`403 Forbidden`) | Module 02–03 + all branch-scoped modules |
| Branch-specific inventory tracking | Module 07 (Inventory) |
| Stock transfers between branches (source, destination, controlled receiving) | Module 07 (Inventory) |
| Consolidated sales reporting across branches | Module 08 (Sales) & Module 14 (Reports) |
