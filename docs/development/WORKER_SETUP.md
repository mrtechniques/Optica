# OPTICA Worker Setup & Deployment Guide

## Execution Modes

### Mode A — Integrated API + Worker (Development / Single-Instance)
Runs HTTP API and BullMQ workers in the same NestJS process:
```bash
QUEUE_WORKER_MODE=integrated
REDIS_URL=redis://127.0.0.1:6379
pnpm --filter ./apps/api start:dev
```

### Mode B — API-Only + Dedicated Worker Process (Production / Multi-Replica)

1. **API replicas** (enqueue jobs and serve HTTP without running workers):
```bash
QUEUE_WORKER_MODE=disabled
# Or set worker mode in dedicated worker deployment while keeping API instances at disabled
pnpm --filter ./apps/api start:prod
```
2. **Dedicated worker process** (`apps/api/src/worker.ts` — no HTTP server or controllers):
```bash
QUEUE_WORKER_MODE=worker
REDIS_URL=redis://127.0.0.1:6379
pnpm --filter ./apps/api start:worker
# Production build:
pnpm --filter ./apps/api start:worker:prod
```

## Example Environment Configuration (No Real Secrets)

```env
NODE_ENV=production
DATABASE_URL=postgresql://user:password@db-host:5432/optica
REDIS_URL=redis://:redis-password@redis-host:6379/0
QUEUE_WORKER_MODE=worker
QUEUE_CONCURRENCY=5
QUEUE_JOB_TIMEOUT_MS=120000
QUEUE_SHUTDOWN_GRACE_MS=30000
QUEUE_KEY_PREFIX=optica:bullmq
```
