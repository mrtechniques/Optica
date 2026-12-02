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
