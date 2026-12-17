const mockWorkerInstances: Array<{
  queueName: string;
  processor: (job: unknown) => Promise<unknown>;
  close: jest.Mock;
  on: jest.Mock;
}> = [];

jest.mock('bullmq', () => {
  const actual = jest.requireActual<typeof import('bullmq')>('bullmq');
  return {
    ...actual,
    Worker: jest.fn(
      (queueName: string, processor: (job: unknown) => Promise<unknown>) => {
        const instance = {
          queueName,
          processor,
          close: jest.fn().mockResolvedValue(undefined),
          on: jest.fn(),
        };
        mockWorkerInstances.push(instance);
        return instance;
      },
    ),
  };
});

import { UnrecoverableError } from 'bullmq';
import { QueueConfigService } from '../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../infrastructure/queue/queue-registry.service';
import { UploadCleanupOrchestratorService } from './cleanup/upload-cleanup-orchestrator.service';
import { UploadCleanupProcessor } from './cleanup/upload-cleanup.processor';
import { DOCUMENT_UPLOAD_CLEANUP_JOB } from './cleanup/upload-cleanup.types';
import { DocumentOperationsProcessor } from './document-operations.processor';
import { ReconciliationEngineService } from './reconciliation/reconciliation-engine.service';
import { ReconciliationProcessor } from './reconciliation/reconciliation.processor';
import { MalwareScanProcessor } from './scanning/malware-scan.processor';
import { MalwareScanService } from './scanning/malware-scan.service';
import { DocumentPurgeProcessor } from './purge/document-purge.processor';
import { DOCUMENT_STORAGE_RECONCILIATION_JOB } from './reconciliation/reconciliation.types';

describe('DocumentOperationsProcessor (Phase 6.4.4.2.3.1 Single Router Worker)', () => {
  beforeEach(() => {
    mockWorkerInstances.length = 0;
  });

  function createHarness() {
    const queueConfig = {
      shouldRunWorkers: jest.fn(() => true),
      getWorkerMode: jest.fn(() => 'integrated'),
      getDefaultJobTimeoutMs: jest.fn(() => 30_000),
      getKeyPrefix: jest.fn(() => 'optica:test:bullmq'),
      getConcurrency: jest.fn(() => 2),
      getShutdownGraceMs: jest.fn(() => 5_000),
    } as unknown as QueueConfigService;

    const connectionService = {
      getBullMqConnectionOptions: jest.fn(() => ({
        host: '127.0.0.1',
        port: 6380,
      })),
      isReady: jest.fn(() => true),
    } as unknown as QueueConnectionService;

    const recordJobCompleted = jest.fn();
    const registryService = {
      recordJobCompleted,
    } as unknown as QueueRegistryService;

    const executeCleanupBatch = jest
      .fn()
      .mockResolvedValue({ cleanedSessions: 1 });
    const orchestrator = {
      isCleanupEnabled: jest.fn(() => true),
      executeCleanupBatch,
    } as unknown as UploadCleanupOrchestratorService;

    const runOrganizationReconciliation = jest
      .fn()
      .mockResolvedValue({ status: 'COMPLETED' });
    const engine = {
      isEnabled: jest.fn(() => true),
      runOrganizationReconciliation,
    } as unknown as ReconciliationEngineService;

    const uploadCleanupHandler = new UploadCleanupProcessor(orchestrator);
    const reconciliationHandler = new ReconciliationProcessor(engine);
    const malwareScanHandler = new MalwareScanProcessor(
      {} as unknown as MalwareScanService,
    );
    const purgeHandler = {
      handleJob: jest.fn(),
    } as unknown as DocumentPurgeProcessor;

    const router = new DocumentOperationsProcessor(
      queueConfig,
      connectionService,
      registryService,
      uploadCleanupHandler,
      reconciliationHandler,
      malwareScanHandler,
      purgeHandler,
    );

    return {
      router,
      executeCleanupBatch,
      runOrganizationReconciliation,
      recordJobCompleted,
    };
  }

  it('registers exactly ONE Worker for DOCUMENT_OPERATIONS and non-worker handlers instantiate none', () => {
    const { router } = createHarness();
    router.onModuleInit();

    expect(mockWorkerInstances).toHaveLength(1);
    expect(mockWorkerInstances[0].queueName).toBe(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
    );
  });

  it('routes document-upload-cleanup exclusively to UploadCleanupOrchestratorService and never touches reconciliation', async () => {
    const {
      router,
      executeCleanupBatch,
      runOrganizationReconciliation,
      recordJobCompleted,
    } = createHarness();
    router.onModuleInit();

    const workerFn = mockWorkerInstances[0].processor;
    const res = await workerFn({
      id: 'job-cleanup-1',
      name: DOCUMENT_UPLOAD_CLEANUP_JOB,
      data: { organizationId: 'org-1', batchSize: 10 },
    });

    expect(res).toEqual({ cleanedSessions: 1 });
    expect(executeCleanupBatch).toHaveBeenCalledTimes(1);
    expect(runOrganizationReconciliation).not.toHaveBeenCalled();
    expect(recordJobCompleted).toHaveBeenCalledWith(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
    );
  });

  it('routes document-storage-reconciliation exclusively to ReconciliationEngineService and never touches upload cleanup', async () => {
    const {
      router,
      executeCleanupBatch,
      runOrganizationReconciliation,
      recordJobCompleted,
    } = createHarness();
    router.onModuleInit();

    const workerFn = mockWorkerInstances[0].processor;
    const res = await workerFn({
      id: 'job-recon-1',
      name: DOCUMENT_STORAGE_RECONCILIATION_JOB,
      data: { organizationId: 'org-1' },
    });

    expect(res).toEqual({ status: 'COMPLETED' });
    expect(runOrganizationReconciliation).toHaveBeenCalledTimes(1);
    expect(executeCleanupBatch).not.toHaveBeenCalled();
    expect(recordJobCompleted).toHaveBeenCalledWith(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
    );
  });

  it('handles alternating cleanup and reconciliation jobs sequentially without collision or UNSUPPORTED_JOB_NAME', async () => {
    const { router, executeCleanupBatch, runOrganizationReconciliation } =
      createHarness();
    router.onModuleInit();
    const workerFn = mockWorkerInstances[0].processor;

    for (let i = 0; i < 4; i += 1) {
      await workerFn({
        id: `c-${i}`,
        name: DOCUMENT_UPLOAD_CLEANUP_JOB,
        data: { batchSize: 5 },
      });
      await workerFn({
        id: `r-${i}`,
        name: DOCUMENT_STORAGE_RECONCILIATION_JOB,
        data: { organizationId: `org-${i}` },
      });
    }

    expect(executeCleanupBatch).toHaveBeenCalledTimes(4);
    expect(runOrganizationReconciliation).toHaveBeenCalledTimes(4);
  });

  it('permanently rejects unsupported job names via UnrecoverableError without retrying', async () => {
    const { router } = createHarness();
    router.onModuleInit();
    const workerFn = mockWorkerInstances[0].processor;

    await expect(
      workerFn({
        id: 'bad-1',
        name: 'unknown-doc-job',
        data: {},
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('preserves retryable errors without wrapping in UnrecoverableError and wraps PermanentJobError in UnrecoverableError', async () => {
    const { router, executeCleanupBatch } = createHarness();
    router.onModuleInit();
    const workerFn = mockWorkerInstances[0].processor;

    executeCleanupBatch.mockRejectedValueOnce(
      new Error('Transient ECONNRESET'),
    );
    await expect(
      workerFn({
        id: 'retry-1',
        name: DOCUMENT_UPLOAD_CLEANUP_JOB,
        data: { batchSize: 5 },
      }),
    ).rejects.not.toBeInstanceOf(UnrecoverableError);

    executeCleanupBatch.mockRejectedValueOnce(
      new PermanentJobError('Invalid org', 'INVALID_ORG'),
    );
    await expect(
      workerFn({
        id: 'perm-1',
        name: DOCUMENT_UPLOAD_CLEANUP_JOB,
        data: { batchSize: 5 },
      }),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });

  it('closes the single Worker gracefully on module destroy', async () => {
    const { router } = createHarness();
    router.onModuleInit();
    const worker = mockWorkerInstances[0];

    await router.onModuleDestroy();
    expect(worker.close).toHaveBeenCalledTimes(1);
  });
});
