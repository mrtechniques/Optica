# OPTICA — Optical Retail & Clinic Management SaaS

OPTICA is a multi-tenant, modular monolith SaaS platform designed for optical shops, optical retail chains, optometrists, and optical clinics in India.

## Repository Structure

```text
OPTICA/
├── apps/
│   ├── web/              # Next.js (App Router, TypeScript, Tailwind CSS)
│   ├── api/              # NestJS REST API (TypeScript, Swagger, OpenAPI)
│   └── mobile/           # Reserved for future Flutter application
├── packages/
│   ├── shared/           # Shared types, response envelopes, module constants
│   ├── config/           # Shared configuration defaults and helpers
│   └── validators/       # Shared Zod validation schemas
├── infrastructure/
│   ├── docker/           # Service Dockerfiles
│   ├── nginx/            # Reverse proxy templates
│   └── scripts/          # Operational scripts
├── docs/                 # Architecture, database, module, API, and dev docs
├── docker-compose.yml    # Local PostgreSQL & Redis development services
├── pnpm-workspace.yaml
└── package.json
```

## Quick Start

1. Copy `.env.example` to `.env` (and optionally `apps/api/.env.example`, `apps/web/.env.example`).
2. Install dependencies:
   ```bash
   pnpm install
   ```
3. Build shared workspace packages:
   ```bash
   pnpm build:packages
   ```
4. Start the backend API (port `4000`, prefix `/api/v1`, Swagger at `/api/docs`):
   ```bash
   pnpm dev:api
   ```
5. Start the web application (port `3000`):
   ```bash
   pnpm dev:web
   ```

See [Development Guide](docs/development/DEVELOPMENT_GUIDE.md) and [Module Status](docs/modules/MODULE_STATUS.md) for full details.
