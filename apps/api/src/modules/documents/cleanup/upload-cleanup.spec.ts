import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job } from 'bullmq';
import { validateEnv } from '../../../config/env.validation';
import { PrismaService } from '../../../database/prisma.service';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { UploadCleanupAuditService } from './upload-cleanup.audit.service';
import { UploadCleanupClaimService } from './upload-cleanup-claim.service';
import { UploadCleanupOrchestratorService } from './upload-cleanup-orchestrator.service';
import { UploadCleanupProcessor } from './upload-cleanup.processor';
import { UploadCleanupRecoveryService } from './upload-cleanup-recovery.service';
import { UploadCleanupScheduler } from './upload-cleanup.scheduler';
import {
  DOCUMENT_UPLOAD_CLEANUP_JOB,
  DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ID,
} from './upload-cleanup.types';

describe('Upload Cleanup & Recovery Unit Tests (Phase 6.2)', () => {
  it('validates cleanup feature flags and rejects inconsistent scheduler config', () => {
    const defaults = validateEnv({});
    expect(defaults.DOCUMENT_UPLOAD_CLEANUP_ENABLED).toBe(false);
    expect(defaults.DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED).toBe(false);
    expect(defaults.DOCUMENT_UPLOAD_CLEANUP_BATCH_SIZE).toBe(100);
    expect(defaults.DOCUMENT_UPLOAD_CLEANUP_GRACE_PERIOD_MINUTES).toBe(15);
    expect(defaults.DOCUMENT_UPLOAD_CLEANUP_INTERVAL_MINUTES).toBe(15);

    expect(() =>
      validateEnv({
        DOCUMENT_UPLOAD_CLEANUP_ENABLED: 'false',
        DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED: 'true',
      }),
    ).toThrow(/DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED requires/);

    expect(() =>
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/optica',
        JWT_ACCESS_SECRET: 'a-very-long-access-secret-12345',
        JWT_REFRESH_SECRET: 'a-very-long-refresh-secret-12345',
        QUEUE_WORKER_MODE: 'disabled',
        DOCUMENT_UPLOAD_CLEANUP_ENABLED: 'true',
      }),
    ).toThrow(/DOCUMENT_UPLOAD_CLEANUP_ENABLED requires Redis/);
  });

  it('keeps scheduler disabled by default and registers only when both flags and Redis are enabled', async () => {
    const upsertSchedulerMock = jest.fn().mockResolvedValue(undefined);
    const queueRegistry = {
      upsertScheduler: upsertSchedulerMock,
    } as unknown as QueueRegistryService;

    const disabledOrchestrator = {
      isCleanupEnabled: () => false,
      isSchedulerEnabled: () => false,
      getIntervalMinutes: () => 15,
    } as unknown as UploadCleanupOrchestratorService;

    const disabledConfig = {
      isQueueEnabled: () => true,
    } as unknown as QueueConfigService;

    const schedDisabled = new UploadCleanupScheduler(
      disabledConfig,
      queueRegistry,
      disabledOrchestrator,
    );
    expect(await schedDisabled.registerIfEnabled()).toBe(false);
    expect(upsertSchedulerMock).not.toHaveBeenCalled();

    const enabledOrchestrator = {
      isCleanupEnabled: () => true,
      isSchedulerEnabled: () => true,
      getIntervalMinutes: () => 15,
    } as unknown as UploadCleanupOrchestratorService;

    const schedEnabled = new UploadCleanupScheduler(
      disabledConfig,
      queueRegistry,
      enabledOrchestrator,
    );
    expect(await schedEnabled.registerIfEnabled()).toBe(true);
    expect(upsertSchedulerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        queueName: QUEUE_NAMES.DOCUMENT_OPERATIONS,
        schedulerId: DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ID,
        jobName: DOCUMENT_UPLOAD_CLEANUP_JOB,
        everyMs: 15 * 60_000,
      }),
    );
  });

  it('rejects enqueue when disabled and delegates to BullMQ when enabled', async () => {
    const prisma = {} as PrismaService;
    const claim = {} as UploadCleanupClaimService;
    const recovery = {} as UploadCleanupRecoveryService;
    const audit = {
      record: jest.fn().mockResolvedValue(undefined),
    } as unknown as UploadCleanupAuditService;
    const enqueueJobMock = jest.fn().mockResolvedValue({
      queueName: QUEUE_NAMES.DOCUMENT_OPERATIONS,
      jobId: 'upload_cleanup_123',
      jobName: DOCUMENT_UPLOAD_CLEANUP_JOB,
    });
    const registry = {
      enqueueJob: enqueueJobMock,
    } as unknown as QueueRegistryService;

    const disabledOrch = new UploadCleanupOrchestratorService(
      prisma,
      new ConfigService({ DOCUMENT_UPLOAD_CLEANUP_ENABLED: false }),
      registry,
      claim,
      recovery,
      audit,
    );

    await expect(
      disabledOrch.enqueueCleanupBatch({ requestedByAdminId: 'admin-1' }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);

    const enabledOrch = new UploadCleanupOrchestratorService(
      prisma,
      new ConfigService({ DOCUMENT_UPLOAD_CLEANUP_ENABLED: true }),
      registry,
      claim,
      recovery,
      audit,
    );

    const res = await enabledOrch.enqueueCleanupBatch({
      requestedByAdminId: 'admin-1',
      batchSize: 50,
    });
    expect(res.jobId).toBe('upload_cleanup_123');
    expect(enqueueJobMock).toHaveBeenCalledTimes(1);
  });

  it('processor rejects invalid job names, invalid payloads, and disabled flags with PermanentJobError', async () => {
    const queueConfig = new QueueConfigService(
      new ConfigService({ QUEUE_WORKER_MODE: 'disabled' }),
    );
    const conn = {} as QueueConnectionService;
    const reg = {} as QueueRegistryService;
    const orchestrator = {
      isCleanupEnabled: jest.fn(() => true),
      executeCleanupBatch: jest.fn().mockResolvedValue({ dryRun: false }),
    } as unknown as UploadCleanupOrchestratorService;

    const processor = new (class extends UploadCleanupProcessor {
      runTest(
        job: Job<
          import('./upload-cleanup.types').UploadCleanupJobPayload,
          import('./upload-cleanup.types').UploadCleanupBatchSummary
        >,
        signal: AbortSignal,
      ) {
        return this.processJob(job, signal);
      }
    })(queueConfig, conn, reg, orchestrator);

    const ac = new AbortController();

    await expect(
      processor.runTest(
        { id: '1', name: 'wrong-job', data: {} } as unknown as Job<
          import('./upload-cleanup.types').UploadCleanupJobPayload,
          import('./upload-cleanup.types').UploadCleanupBatchSummary
        >,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    await expect(
      processor.runTest(
        {
          id: '2',
          name: DOCUMENT_UPLOAD_CLEANUP_JOB,
          data: { batchSize: 9999 },
        } as unknown as Job<
          import('./upload-cleanup.types').UploadCleanupJobPayload,
          import('./upload-cleanup.types').UploadCleanupBatchSummary
        >,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    (orchestrator.isCleanupEnabled as jest.Mock).mockReturnValueOnce(false);
    await expect(
      processor.runTest(
        {
          id: '3',
          name: DOCUMENT_UPLOAD_CLEANUP_JOB,
          data: { batchSize: 10 },
        } as unknown as Job<
          import('./upload-cleanup.types').UploadCleanupJobPayload,
          import('./upload-cleanup.types').UploadCleanupBatchSummary
        >,
        ac.signal,
      ),
    ).rejects.toBeInstanceOf(PermanentJobError);

    await expect(
      processor.runTest(
        {
          id: '4',
          name: DOCUMENT_UPLOAD_CLEANUP_JOB,
          data: { batchSize: 25 },
        } as unknown as Job<
          import('./upload-cleanup.types').UploadCleanupJobPayload,
          import('./upload-cleanup.types').UploadCleanupBatchSummary
        >,
        ac.signal,
      ),
    ).resolves.toEqual({ dryRun: false });
  });
});
