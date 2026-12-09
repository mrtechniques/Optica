import { ConfigService } from '@nestjs/config';
import { validateEnv } from '../../config/env.validation';
import { DistributedLockService } from './distributed-lock.service';
import { QueueHealthService } from './queue-health.service';
import {
  buildStableJobId,
  isPermanentJobError,
  runWithJobTimeout,
} from './queue-idempotency.util';
import { QueueRegistryService } from './queue-registry.service';
import { QueueConfigService, sanitizeRedisUrlForLogs } from './queue.config';
import { QueueConnectionService } from './queue.connection';
import { QUEUE_NAMES, RETRY_PROFILES } from './queue.constants';
import {
  DistributedLockError,
  InvalidQueueNameError,
  PermanentJobError,
  QueueUnavailableError,
} from './queue.errors';

describe('Queue Infrastructure (Module 19 Phase 6.1)', () => {
  it('sanitizes Redis URLs without leaking credentials', () => {
    expect(
      sanitizeRedisUrlForLogs(
        'redis://user:super-secret@redis.internal:6380/1',
      ),
    ).toBe('redis://redis.internal:6380');
    expect(sanitizeRedisUrlForLogs(undefined)).toBe('unconfigured');
  });

  it('requires REDIS_URL in production when QUEUE_WORKER_MODE is not disabled', () => {
    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/optica',
        JWT_ACCESS_SECRET: 'a-very-long-access-secret-12345',
        JWT_REFRESH_SECRET: 'a-very-long-refresh-secret-12345',
        QUEUE_WORKER_MODE: 'worker',
      }),
    ).toThrow(/REDIS_URL is required in production/);

    const validDisabled = validateEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://u:p@localhost:5432/optica',
      JWT_ACCESS_SECRET: 'a-very-long-access-secret-12345',
      JWT_REFRESH_SECRET: 'a-very-long-refresh-secret-12345',
      QUEUE_WORKER_MODE: 'disabled',
    });
    expect(validDisabled.QUEUE_WORKER_MODE).toBe('disabled');

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/optica',
        JWT_ACCESS_SECRET: 'a-very-long-access-secret-12345',
        JWT_REFRESH_SECRET: 'a-very-long-refresh-secret-12345',
        QUEUE_WORKER_MODE: 'api_only',
      }),
    ).toThrow(/REDIS_URL is required in production/);
  });

  it('distinguishes integrated, worker, api_only, and disabled execution modes', () => {
    const integrated = new QueueConfigService(
      new ConfigService({
        REDIS_URL: 'redis://127.0.0.1:6379',
        QUEUE_WORKER_MODE: 'integrated',
      }),
    );
    expect(integrated.isQueueEnabled()).toBe(true);
    expect(integrated.shouldRunWorkers()).toBe(true);

    const worker = new QueueConfigService(
      new ConfigService({
        REDIS_URL: 'redis://127.0.0.1:6379',
        QUEUE_WORKER_MODE: 'worker',
      }),
    );
    expect(worker.isQueueEnabled()).toBe(true);
    expect(worker.shouldRunWorkers()).toBe(true);

    const apiOnly = new QueueConfigService(
      new ConfigService({
        REDIS_URL: 'redis://127.0.0.1:6379',
        QUEUE_WORKER_MODE: 'api_only',
      }),
    );
    expect(apiOnly.isQueueEnabled()).toBe(true);
    expect(apiOnly.shouldRunWorkers()).toBe(false);

    const disabled = new QueueConfigService(
      new ConfigService({
        REDIS_URL: 'redis://127.0.0.1:6379',
        QUEUE_WORKER_MODE: 'disabled',
      }),
    );
    expect(disabled.isQueueEnabled()).toBe(false);
    expect(disabled.shouldRunWorkers()).toBe(false);
  });

  it('builds retry profile job options and detects permanent errors', () => {
    const config = new QueueConfigService(
      new ConfigService({
        REDIS_URL: 'redis://127.0.0.1:6379',
        QUEUE_WORKER_MODE: 'integrated',
      }),
    );

    expect(config.isQueueEnabled()).toBe(true);
    expect(config.shouldRunWorkers()).toBe(true);

    const transientOpts = config.buildBullMqJobOptions(
      RETRY_PROFILES.TRANSIENT_INFRA,
      { jobId: 'job-1' },
    );
    expect(transientOpts.attempts).toBe(5);
    expect(transientOpts.backoff).toEqual({
      type: 'exponential',
      delay: 2000,
      jitter: 0.2,
    });

    const permOpts = config.buildBullMqJobOptions(
      RETRY_PROFILES.PERMANENT_VALIDATION,
    );
    expect(permOpts.attempts).toBe(1);
    expect(permOpts.backoff).toBeUndefined();

    expect(isPermanentJobError(new PermanentJobError('bad input'))).toBe(true);
    expect(isPermanentJobError(new Error('transient'))).toBe(false);
  });

  it('produces deterministic stable job IDs and enforces timeouts', async () => {
    const id1 = buildStableJobId('cleanup', ['org-1', 42]);
    const id2 = buildStableJobId('cleanup', ['org-1', 42]);
    const id3 = buildStableJobId('cleanup', ['org-2', 42]);
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).not.toContain(':');

    await expect(
      runWithJobTimeout(20, async () => {
        await new Promise((r) => setTimeout(r, 150));
        return 'late';
      }),
    ).rejects.toThrow(/exceeded timeout/);
  });

  it('enforces distributed lock ownership on acquire, renew, release, and timeout', async () => {
    const store = new Map<string, string>();
    const fakeRedis = {
      set: jest.fn((key: string, val: string) => {
        if (store.has(key)) return Promise.resolve(null);
        store.set(key, val);
        return Promise.resolve('OK');
      }),
      eval: jest.fn(
        (script: string, _numKeys: number, key: string, token: string) => {
          const current = store.get(key);
          if (current !== token) return Promise.resolve(0);
          if (script.includes('del')) {
            store.delete(key);
          }
          return Promise.resolve(1);
        },
      ),
    };

    const mockConn = {
      assertAvailable: jest.fn(() => Promise.resolve(fakeRedis)),
    } as unknown as QueueConnectionService;
    const queueConfig = new QueueConfigService(
      new ConfigService({ QUEUE_KEY_PREFIX: 'optica:test' }),
    );

    const locks = new DistributedLockService(mockConn, queueConfig);

    const handleA = await locks.tryAcquire('org:1', 5000);
    expect(handleA).not.toBeNull();
    expect(await locks.tryAcquire('org:1', 5000)).toBeNull();

    expect(await locks.renew(handleA!, 10000)).toBe(true);

    // Stale worker with wrong token cannot renew or release
    const staleHandle = { ...handleA!, token: 'wrong-token' };
    expect(await locks.renew(staleHandle, 10000)).toBe(false);
    expect(await locks.release(staleHandle)).toBe(false);
    expect(store.has(handleA!.key)).toBe(true);

    expect(await locks.release(handleA!)).toBe(true);
    expect(store.has(handleA!.key)).toBe(false);

    // Bounded wait times out if lock remains held
    await locks.tryAcquire('org:2', 5000);
    await expect(
      locks.acquireWithWait('org:2', {
        waitTimeoutMs: 60,
        retryIntervalMs: 20,
      }),
    ).rejects.toBeInstanceOf(DistributedLockError);
  });

  it('rejects arbitrary queue names and fails explicitly when Redis is unavailable', async () => {
    const queueConfig = new QueueConfigService(
      new ConfigService({ QUEUE_WORKER_MODE: 'disabled' }),
    );
    const conn = new QueueConnectionService(queueConfig);
    const registry = new QueueRegistryService(queueConfig, conn);

    expect(() => registry.assertValidQueueName('evil-queue')).toThrow(
      InvalidQueueNameError,
    );

    await expect(
      registry.enqueueJob(QUEUE_NAMES.DOCUMENT_OPERATIONS, 'test-job', {}),
    ).rejects.toBeInstanceOf(QueueUnavailableError);

    const health = new QueueHealthService(queueConfig, conn, registry);
    const summary = await health.getHealthSummary();
    expect(summary.status).toBe('DISABLED');
    expect(summary.workersActive).toBe(false);
    expect(summary.redis.status).toBe('DISABLED');

    // API-only mode with Redis DOWN reports DOWN and workersActive=false
    const apiOnlyConfig = new QueueConfigService(
      new ConfigService({
        QUEUE_WORKER_MODE: 'api_only',
        REDIS_URL: 'redis://127.0.0.1:6399',
      }),
    );
    const apiOnlyConn = {
      ping: jest.fn(() =>
        Promise.resolve({
          status: 'DOWN' as const,
          latencyMs: null,
          lastConnectedAt: null,
          lastErrorAt: new Date().toISOString(),
        }),
      ),
    } as unknown as QueueConnectionService;
    const apiOnlyRegistry = {
      getRegisteredQueueNames: () => [QUEUE_NAMES.DOCUMENT_OPERATIONS],
    } as unknown as QueueRegistryService;
    const apiOnlyHealth = new QueueHealthService(
      apiOnlyConfig,
      apiOnlyConn,
      apiOnlyRegistry,
    );
    const downSummary = await apiOnlyHealth.getHealthSummary();
    expect(downSummary.status).toBe('DOWN');
    expect(downSummary.workerMode).toBe('api_only');
    expect(downSummary.workersActive).toBe(false);
  });
});
