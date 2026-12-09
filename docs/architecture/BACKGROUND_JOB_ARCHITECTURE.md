# OPTICA Background Job Architecture

## Overview

OPTICA uses **BullMQ (`^6.7.13`)**, **`@nestjs/bullmq` (`^12.0.2`)**, and **`ioredis` (`^6.1.1`)** inside the existing NestJS modular monolith, backed by Redis (`REDIS_URL`).

## Module Layout

`apps/api/src/infrastructure/queue/`:
- `queue.constants.ts`: Allowlisted queue names (`QUEUE_NAMES`), worker modes (`QUEUE_WORKER_MODES`), and retry profile names (`RETRY_PROFILES`).
- `queue.config.ts`: `QueueConfigService`, retry profile definitions (`RETRY_PROFILE_CONFIGS`), and `sanitizeRedisUrlForLogs`.
- `queue.connection.ts`: `QueueConnectionService` managing the `ioredis` client, health pings, explicit unavailability errors, and graceful teardown.
- `queue-registry.service.ts`: `QueueRegistryService` registering allowed queues, enqueueing jobs, managing BullMQ Job Schedulers (`upsertJobScheduler`), and returning payload-redacted failed job summaries.
- `queue-health.service.ts`: `QueueHealthService` reporting Redis connectivity, worker mode, queue counts, and `lastSuccessfulProcessingAt`.
- `distributed-lock.service.ts`: `DistributedLockService` implementing Redis `SET NX PX` locks with Lua-verified ownership renewal and release.
- `queue-idempotency.util.ts`: `buildStableJobId`, `isPermanentJobError`, and `runWithJobTimeout`.
- `processors/base-queue.processor.ts`: Reusable `BaseQueueProcessor` base class for BullMQ workers with timeout enforcement, stalled-job settings, permanent-error unrecoverable wrapping, and graceful shutdown.

## Registered Queues

| Queue Name | Constant | Purpose |
|---|---|---|
| `optica-document-operations` | `QUEUE_NAMES.DOCUMENT_OPERATIONS` | Future document cleanup, reconciliation, retention, and malware scan jobs |
| `optica-notification-dispatch` | `QUEUE_NAMES.NOTIFICATION_DISPATCH` | Future notification dispatch workloads |
| `optica-report-generation` | `QUEUE_NAMES.REPORT_GENERATION` | Future report export workloads |
| `optica-subscription-billing` | `QUEUE_NAMES.SUBSCRIPTION_BILLING` | Future subscription billing tasks |

## Reliability Guarantees

1. **No Silent Fallback:** When Redis is unavailable or `QUEUE_WORKER_MODE=disabled`, `QueueRegistryService.enqueueJob` and `DistributedLockService` throw `QueueUnavailableError` (HTTP `503`) rather than silently dropping jobs or falling back to in-memory execution.
2. **Idempotency:** BullMQ `jobId` deduplication (`buildStableJobId`) prevents duplicate enqueues, while business-critical mutations must still use PostgreSQL conditional transitions and `FOR UPDATE` locks.
3. **Distributed Coordination:** `DistributedLockService` uses unique per-owner UUID tokens and Lua scripts (`GET == token`) for renewal and release so a stale worker cannot renew or delete another worker's lock.
4. **No PII in Job Names/Logs:** Job payloads and Redis URLs with credentials are never logged.
