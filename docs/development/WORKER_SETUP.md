# OPTICA Worker Setup & Deployment Guide

## Execution Modes

| Mode | HTTP API | Enqueue Producers | Workers Registered | Redis Required |
|---|---|---|---|---|
| `integrated` | Yes (`main.ts`) | Yes | Yes | Yes |
| `worker` | No (`worker.ts`) | Yes | Yes | Yes |
| `api_only` | Yes (`main.ts`) | Yes | No | Yes |
| `disabled` | Yes (`main.ts`) | No (fails with `503 QUEUE_UNAVAILABLE`) | No | No |

### Mode A — Integrated API + Worker (Development / Single-Instance)
```bash
QUEUE_WORKER_MODE=integrated
REDIS_URL=redis://127.0.0.1:6379
pnpm --filter ./apps/api start:dev
```

### Mode B — API-Only Producers + Dedicated Worker Process (Production / Multi-Replica)

1. **API-only replicas** (enqueue jobs and serve HTTP without registering workers):
```bash
QUEUE_WORKER_MODE=api_only
REDIS_URL=redis://127.0.0.1:6379
pnpm --filter ./apps/api start:prod
```

2. **Dedicated worker replicas** (`apps/api/src/worker.ts` — no HTTP server or controllers):
```bash
QUEUE_WORKER_MODE=worker
REDIS_URL=redis://127.0.0.1:6379
pnpm --filter ./apps/api start:worker
# Production build:
pnpm --filter ./apps/api start:worker:prod
```

### Mode C — Explicitly Disabled Queues
```bash
QUEUE_WORKER_MODE=disabled
pnpm --filter ./apps/api start:prod
```

## Verifying Redis & Queue Health

- Platform health: `GET /api/v1/platform/system-health` (checks `redis` TCP `PING` and `queuesAndPipelines.bullmq`)
- Queue health: `GET /api/v1/platform/queues/health` (requires `PLATFORM_PERMISSIONS.HEALTH_VIEW`)
- Failed jobs (redacted): `GET /api/v1/platform/queues/:queueName/failed?page=1&limit=20`

## Recovery & Coordination Model

- **Redis Outage:** `QueueHealthService` reports `DOWN` and enqueues fail with `503 QUEUE_UNAVAILABLE`. When Redis recovers, `ioredis` reconnects automatically.
- **Worker Crash:** BullMQ stalled-job recovery re-queues stalled jobs after `lockDuration` (`60000` ms).
- **Redis Coordination vs. PostgreSQL Correctness:** Redis `SET PX NX` locks (`DistributedLockService`) coordinate concurrent workers, while PostgreSQL `FOR UPDATE` locks and conditional `updateMany` transitions remain the authoritative source of truth for business state and quotas.
