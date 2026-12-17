import { ConflictException } from '@nestjs/common';
import {
  StorageObjectNotFoundError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from '../storage/storage-errors';
import { DocumentPurgeProcessor } from './document-purge.processor';
import { DocumentPurgeScheduler } from './document-purge.scheduler';
import { PurgeTaskService } from './purge-task.service';

describe('PurgeTaskService, DocumentPurgeProcessor & DocumentPurgeScheduler (unit)', () => {
  const orgId = '11111111-1111-4111-8111-111111111111';
  const docId = '22222222-2222-4222-8222-222222222222';
  const reqId = '33333333-3333-4333-8333-333333333333';
  const taskId = '44444444-4444-4444-8444-444444444444';
  const verId = '55555555-5555-4555-8555-555555555555';

  function makeStorageConfig(enabled = true) {
    return {
      isPurgeExecutionEnabled: jest.fn().mockReturnValue(enabled),
      isPurgeSchedulerEnabled: jest.fn().mockReturnValue(false),
      getPurgeGracePeriodMs: jest.fn().mockReturnValue(0),
      getPurgeClaimLeaseMs: jest.fn().mockReturnValue(120_000),
      getPurgeIntervalMinutes: jest.fn().mockReturnValue(15),
    };
  }

  it('rejects runBatch and processor execution when DOCUMENT_PURGE_EXECUTION_ENABLED is false', async () => {
    const storageConfig = makeStorageConfig(false);
    const service = new PurgeTaskService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      storageConfig as never,
    );
    const batchRes = await service.runBatch();
    expect(batchRes.executed).toBe(false);
    expect(batchRes.disabledReason).toContain(
      'DOCUMENT_PURGE_EXECUTION_ENABLED',
    );

    const processor = new DocumentPurgeProcessor(
      service,
      storageConfig as never,
    );
    const procRes = await processor.handleJob(
      { id: 'j1', data: {} } as never,
      new AbortController().signal,
    );
    expect(procRes.executed).toBe(false);
  });

  it('keeps DocumentPurgeScheduler disabled by default', async () => {
    const scheduler = new DocumentPurgeScheduler(
      { isQueueEnabled: jest.fn().mockReturnValue(true) } as never,
      { upsertScheduler: jest.fn() } as never,
      makeStorageConfig(false) as never,
    );
    expect(await scheduler.registerIfEnabled()).toBe(false);
  });

  it('aborts execution immediately when lease renewal fails (stale worker fencing)', async () => {
    const tx = {
      documentPurgeTask: {
        findUnique: jest.fn().mockResolvedValue({
          id: taskId,
          organizationId: orgId,
          documentId: docId,
          purgeRequestId: reqId,
          claimToken: 'token-1',
          leaseExpiresAt: new Date(Date.now() + 60_000),
          attemptCount: 1,
          maxAttempts: 5,
          purgeRequest: {
            id: reqId,
            status: 'APPROVED',
            expiresAt: new Date(Date.now() + 60_000),
          },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      document: {
        findFirst: jest.fn().mockResolvedValue({
          id: docId,
          organizationId: orgId,
          customerId: null,
          patientId: null,
          salesInvoiceId: null,
        }),
      },
      documentPurgeTaskVersion: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'tv1',
            documentVersionId: verId,
            versionNumber: 1,
            storageKey: 'orgs/1/v1.pdf',
            attemptKey: 'ak-1',
          },
        ]),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      documentPurgeTask: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }), // renewLease fails
      },
    };
    const storageService = {
      deleteObject: jest.fn(),
      headObject: jest.fn(),
    };
    const service = new PurgeTaskService(
      prisma as never,
      {
        evaluateEligibilityInTx: jest
          .fn()
          .mockResolvedValue({ eligible: true, reasons: [] }),
      } as never,
      { acquireDocumentScopeLocksInTx: jest.fn() } as never,
      { recordAccess: jest.fn() } as never,
      {} as never,
      storageService as never,
      makeStorageConfig(true) as never,
    );

    const outcome = await service.executeClaimedTask(taskId, 'token-1');
    expect(outcome).toBe('LEASE_LOST');
    expect(storageService.deleteObject).not.toHaveBeenCalled();
  });

  it('classifies timeout as UNCERTAIN_STORAGE and provider unavailable as FAILED_RETRYABLE without releasing quota', async () => {
    const tv = {
      id: 'tv1',
      documentVersionId: verId,
      versionNumber: 1,
      storageKey: 'orgs/1/v1.pdf',
      attemptKey: 'ak-1',
    };
    const tx = {
      documentPurgeTask: {
        findUnique: jest.fn().mockResolvedValue({
          id: taskId,
          organizationId: orgId,
          documentId: docId,
          purgeRequestId: reqId,
          claimToken: 'token-1',
          leaseExpiresAt: new Date(Date.now() + 60_000),
          attemptCount: 1,
          maxAttempts: 5,
          purgeRequest: {
            id: reqId,
            status: 'APPROVED',
            expiresAt: new Date(Date.now() + 60_000),
          },
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      document: {
        findFirst: jest.fn().mockResolvedValue({
          id: docId,
          organizationId: orgId,
          customerId: null,
          patientId: null,
          salesInvoiceId: null,
        }),
        count: jest.fn().mockResolvedValue(0),
      },
      documentVersion: { count: jest.fn().mockResolvedValue(0) },
      documentUploadSession: { count: jest.fn().mockResolvedValue(0) },
      documentStorageReservation: { count: jest.fn().mockResolvedValue(0) },
      documentUploadAttempt: { count: jest.fn().mockResolvedValue(0) },
      documentPurgeTaskVersion: {
        findMany: jest.fn().mockResolvedValue([tv]),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      documentPurgeTask: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const storageService = {
      deleteObject: jest
        .fn()
        .mockRejectedValueOnce(new StorageTimeoutError('S3 timeout'))
        .mockRejectedValueOnce(new StorageProviderUnavailableError('S3 503')),
      headObject: jest.fn(),
    };
    const quotaService = {
      withOrganizationQuotaLock: jest.fn(),
    };
    const service = new PurgeTaskService(
      prisma as never,
      {
        evaluateEligibilityInTx: jest
          .fn()
          .mockResolvedValue({ eligible: true, reasons: [] }),
      } as never,
      { acquireDocumentScopeLocksInTx: jest.fn() } as never,
      { recordAccess: jest.fn() } as never,
      quotaService as never,
      storageService as never,
      makeStorageConfig(true) as never,
    );

    const out1 = await service.executeClaimedTask(taskId, 'token-1');
    expect(out1).toBe('UNCERTAIN_STORAGE');
    expect(quotaService.withOrganizationQuotaLock).not.toHaveBeenCalled();

    const out2 = await service.executeClaimedTask(taskId, 'token-1');
    expect(out2).toBe('FAILED_RETRYABLE');
    expect(quotaService.withOrganizationQuotaLock).not.toHaveBeenCalled();
  });

  it('handles StorageObjectNotFoundError idempotently via ALREADY_MISSING when headObject confirms absent', async () => {
    const tv = {
      id: 'tv1',
      documentVersionId: verId,
      versionNumber: 1,
      storageKey: 'orgs/1/v1.pdf',
      fileSizeBytes: BigInt(100),
      attemptKey: 'ak-1',
      outcome: 'ALREADY_MISSING',
    };
    const tx = {
      documentPurgeTask: {
        findUnique: jest.fn().mockResolvedValue({
          id: taskId,
          organizationId: orgId,
          documentId: docId,
          purgeRequestId: reqId,
          claimToken: 'token-1',
          leaseExpiresAt: new Date(Date.now() + 60_000),
          attemptCount: 1,
          maxAttempts: 5,
          purgeRequest: {
            id: reqId,
            status: 'APPROVED',
            expiresAt: new Date(Date.now() + 60_000),
          },
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: taskId,
          organizationId: orgId,
          documentId: docId,
          purgeRequestId: reqId,
          claimToken: 'token-1',
          leaseExpiresAt: new Date(Date.now() + 60_000),
          quotaReleased: false,
          status: 'IN_PROGRESS',
          purgeRequest: { id: reqId, status: 'APPROVED' },
          versions: [tv],
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      document: {
        findFirst: jest.fn().mockResolvedValue({
          id: docId,
          organizationId: orgId,
          customerId: null,
          patientId: null,
          salesInvoiceId: null,
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: docId,
          status: 'DELETION_PENDING',
          legalHold: false,
          customerId: null,
          patientId: null,
          salesInvoiceId: null,
        }),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn().mockResolvedValue({}),
      },
      documentVersion: {
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      documentUploadSession: { count: jest.fn().mockResolvedValue(0) },
      documentStorageReservation: { count: jest.fn().mockResolvedValue(0) },
      documentUploadAttempt: { count: jest.fn().mockResolvedValue(0) },
      documentPurgeTaskVersion: {
        findMany: jest.fn().mockResolvedValue([tv]),
        update: jest.fn().mockResolvedValue({}),
      },
      documentStorageUsage: { update: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
      documentPurgeTask: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    const storageService = {
      deleteObject: jest
        .fn()
        .mockRejectedValue(new StorageObjectNotFoundError('missing')),
      headObject: jest.fn().mockResolvedValue({ exists: false }),
    };
    const quotaService = {
      withOrganizationQuotaLock: jest.fn(
        async (
          _org: string,
          cb: (t: unknown, u: unknown) => Promise<unknown>,
        ) => cb(tx, { usedBytes: BigInt(100), fileCount: 1 }),
      ),
    };
    const service = new PurgeTaskService(
      prisma as never,
      {
        evaluateEligibilityInTx: jest
          .fn()
          .mockResolvedValue({ eligible: true, reasons: [] }),
      } as never,
      {
        acquireDocumentScopeLocksInTx: jest.fn(),
        findActiveHoldsForDocumentInTx: jest.fn().mockResolvedValue([]),
      } as never,
      { recordAccess: jest.fn() } as never,
      quotaService as never,
      storageService as never,
      makeStorageConfig(true) as never,
    );

    const out = await service.executeClaimedTask(taskId, 'token-1');
    expect(out).toBe('COMPLETED');
    expect(tx.document.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: 'PURGED' }) as unknown,
      }),
    );
  });

  it('rejects createTaskForApprovedRequest when request is not APPROVED', async () => {
    const tx = {
      documentPurgeRequest: {
        findFirst: jest.fn().mockResolvedValue({
          id: reqId,
          documentId: docId,
          status: 'REQUESTED',
        }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          id: reqId,
          documentId: docId,
          status: 'REQUESTED',
        }),
      },
      document: {
        findFirst: jest.fn().mockResolvedValue({
          id: docId,
          organizationId: orgId,
          customerId: null,
          patientId: null,
          salesInvoiceId: null,
        }),
      },
      documentPurgeTask: {
        findUnique: jest.fn().mockResolvedValue(null),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
    };
    const prisma = {
      $transaction: jest.fn((fn: (t: unknown) => Promise<unknown>) => fn(tx)),
    };
    const service = new PurgeTaskService(
      prisma as never,
      {} as never,
      { acquireDocumentScopeLocksInTx: jest.fn() } as never,
      {} as never,
      {} as never,
      {} as never,
      makeStorageConfig(true) as never,
    );

    await expect(
      service.createTaskForApprovedRequest(orgId, reqId),
    ).rejects.toThrow(ConflictException);
  });
});
