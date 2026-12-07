# OPTICA — Deployment Guide

## 1. Prerequisites
- Node.js 22+, pnpm 10+
- PostgreSQL 18 (with least-privilege application user and dedicated backup role)
- Redis 7+
- Reverse proxy (Nginx / Cloudflare) terminating TLS (`HTTPS`)

## 2. Build & Database Migration
```powershell
pnpm install --frozen-lockfile
pnpm --filter @optica/shared build
pnpm --filter @optica/validators build
pnpm --filter api prisma:generate
pnpm --filter api prisma:migrate:deploy
pnpm --filter api build
pnpm build:web
```

## 3. Process Startup
- **Backend API**: `NODE_ENV=production node apps/api/dist/main.js` (port `4000`, prefix `/api/v1`)
- **Frontend Web**: `NODE_ENV=production pnpm --filter web start` (port `3000`)
- **Health Checks**: `GET /api/v1/health` and `GET /api/v1/health/ready`
