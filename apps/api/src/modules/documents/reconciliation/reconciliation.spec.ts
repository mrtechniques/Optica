import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { validateEnv } from '../../../config/env.validation';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { ReconciliationEngineService } from './reconciliation-engine.service';
import { ReconciliationProcessor } from './reconciliation.processor';
import { ReconciliationScheduler } from './reconciliation.scheduler';
import {
  DOCUMENT_STORAGE_RECONCILIATION_JOB,
  DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ID,
  ReconciliationRunOptions,
} from './reconciliation.types';

describe('Storage Reconciliation Unit Tests (Phase 6.3)', () => {
  it('validates reconciliation feature flags and rejects scheduler without reconciliation enabled', () => {
    const defaults = validateEnv({});
    expect(defaults.DOCUMENT_STORAGE_RECONCILIATION_ENABLED).toBe(false);
    expect(defaults.DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED).toBe(
      false,
    );
    expect(defaults.DOCUMENT_STORAGE_ORPHAN_GRACE_HOURS).toBe(24);
    expect(defaults.DOCUMENT_STORAGE_RECONCILIATION_BATCH_SIZE).toBe(200);

    expect(() =>
      validateEnv({
        DOCUMENT_STORAGE_RECONCILIATION_ENABLED: 'false',
        DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED: 'true',
      }),
    ).toThrow(/DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED requires/);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/optica',
        JWT_ACCESS_SECRET: 'a-very-long-access-secret-12345',
        JWT_REFRESH_SECRET: 'a-very-long-refresh-secret-12345',
        QUEUE_WORKER_MODE: 'disabled',
        DOCUMENT_STORAGE_RECONCILIATION_ENABLED: 'true',
      }),
    ).toThrow(/DOCUMENT_STORAGE_RECONCILIATION_ENABLED requires Redis/);
  });

  it('keeps reconciliation scheduler disabled by default and registers only when enabled', async () => {
    const upsertMock = jest.fn().mockResolvedValue(undefined);
    const queueRegistry = {
      upsertScheduler: upsertMock,
    } as unknown as QueueRegistryService;
    const queueConfig = {
      isQueueEnabled: () => true,
    } as unknown as QueueConfigService;

    const disabledSched = new ReconciliationScheduler(
      queueConfig,
      queueRegistry,
      {
        isEnabled: () => false,
        isSchedulerEnabled: () => false,
        getIntervalMinutes: () => 1440,
      } as unknown as ReconciliationEngineService,
    );
    expect(await disabledSched.registerIfEnabled()).toBe(false);
    expect(upsertMock).not.toHaveBeenCalled();

    const enabledSched = new ReconciliationScheduler(
      queueConfig,
      queueRegistry,
      {
        isEnabled: () => true,
        isSchedulerEnabled: () => true,
        getIntervalMinutes: () => 1440,
      } as unknown as ReconciliationEngineService,
    );
    expect(await enabledSched.registerIfEnabled()).toBe(true);
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({
        queueName: QUEUE_NAMES.DOCUMENT_OPERATIONS,
        schedulerId: DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ID,
        jobName: DOCUMENT_STORAGE_RECONCILIATION_JOB,
      }),
    );
  });

  it('processor rejects invalid job names, missing organizationId, and disabled flags', async () => {
    const queueConfig = new QueueConfigService(
      new ConfigService({ QUEUE_WORKER_MODE: 'disabled' }),
    );
    const engine = {
      isEnabled: jest.fn(() => true),
      runOrganizationReconciliation: jest
        .fn()
        .mockResolvedValue({ status: 'COMPLETED' }),
    } as unknown as ReconciliationEngineService;

    const proc = new (class extends ReconciliationProcessor {
      runTest(
        job: Job<ReconciliationRunOptions, unknown>,
        signal: AbortSignal,
      ) {
        return this.processJob(job, signal);
      }
    })(
      queueConfig,
      {} as QueueConnectionService,
      {} as QueueRegistryService,
      engine,
    );

    const ac = new AbortController();
    await expect(
      proc.runTest(
        {
          id: '1',
          name: 'wrong-job',
          data: { organizationId: 'o1' },
        } as unknown as Job<ReconciliationRunOptions, unknown>,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    await expect(
      proc.runTest(
        {
          id: '2',
          name: DOCUMENT_STORAGE_RECONCILIATION_JOB,
          data: {},
        } as unknown as Job<ReconciliationRunOptions, unknown>,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    (engine.isEnabled as jest.Mock).mockReturnValueOnce(false);
    await expect(
      proc.runTest(
        {
          id: '3',
          name: DOCUMENT_STORAGE_RECONCILIATION_JOB,
          data: { organizationId: 'o1' },
        } as unknown as Job<ReconciliationRunOptions, unknown>,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    await expect(
      proc.runTest(
        {
          id: '4',
          name: DOCUMENT_STORAGE_RECONCILIATION_JOB,
          data: { organizationId: 'o1' },
        } as unknown as Job<ReconciliationRunOptions, unknown>,
        ac.signal,
      ),
    ).resolves.toEqual({ status: 'COMPLETED' });
  });
});
