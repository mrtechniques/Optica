# OPTICA Queue Operations & Monitoring

## Environment Variables

| Variable | Default | Description |
|---|---|---|
| `REDIS_URL` | Optional in dev/test; required in production if queues enabled | Redis connection URI (`redis://` or `rediss://`). Never logged with credentials. |
| `QUEUE_WORKER_MODE` | `integrated` (if `REDIS_URL` set) / `disabled` (otherwise in non-prod) | `integrated`, `worker`, `api_only`, or `disabled`. |
| `QUEUE_CONCURRENCY` | `5` | Concurrent jobs per worker instance (1–100). |
| `QUEUE_JOB_TIMEOUT_MS` | `120000` | Per-job execution timeout in milliseconds. |
| `QUEUE_SHUTDOWN_GRACE_MS` | `30000` | Graceful worker close timeout on `SIGINT`/`SIGTERM`. |
| `QUEUE_KEY_PREFIX` | `optica:bullmq` | Redis key prefix for BullMQ keys and distributed locks. |

## Retry Profiles

| Profile | Attempts | Initial Delay | Max Backoff | Jitter |
|---|---|---|---|---|
| `TRANSIENT_INFRA` | 5 | 2,000 ms | 120,000 ms | 0.2 |
| `RATE_LIMITED` | 8 | 5,000 ms | 300,000 ms | 0.3 |
| `PERMANENT_VALIDATION` | 1 | 0 ms | 0 ms | 0 |
| `DB_CONFLICT` | 4 | 500 ms | 15,000 ms | 0.25 |
| `STORAGE_OUTAGE` | 6 | 10,000 ms | 600,000 ms | 0.2 |

Errors wrapped in `PermanentJobError` (subclass of BullMQ `UnrecoverableError`) stop retrying immediately regardless of remaining attempts.

## Platform Health & Monitoring Endpoints

All endpoints require Platform RBAC `PLATFORM_PERMISSIONS.HEALTH_VIEW` (`PlatformAuthGuard` + `PlatformPermissionsGuard`):
- `GET /api/v1/platform/system-health` — includes `queuesAndPipelines.bullmq` health summary.
- `GET /api/v1/platform/queues/health` — returns Redis connectivity, `workerMode`, `workersActive`, registered queue names, and `waiting`/`active`/`delayed`/`failed`/`paused` counts.
- `GET /api/v1/platform/queues/:queueName/failed?page=1&limit=20` — returns paginated, payload-redacted failed job summaries for allowlisted queues only.

## Failure Recovery

- **Redis Outage:** `QueueHealthService` reports `DOWN`; new enqueues fail explicitly with `503 QUEUE_UNAVAILABLE`. Once Redis recovers, `ioredis` reconnects automatically with capped exponential backoff.
- **Worker Crash:** BullMQ stalled-job detection (`stalledInterval: 30000`, `maxStalledCount: 2`) re-queues stalled jobs after `lockDuration` (`60000` ms).
