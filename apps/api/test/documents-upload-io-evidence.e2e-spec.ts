import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { UploadCleanupOrchestratorService } from '../src/modules/documents/cleanup/upload-cleanup-orchestrator.service';
import { UploadCleanupRecoveryService } from '../src/modules/documents/cleanup/upload-cleanup-recovery.service';
import { UploadCleanupClaimService } from '../src/modules/documents/cleanup/upload-cleanup-claim.service';
import { StorageTimeoutError } from '../src/modules/documents/storage/storage-errors';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { DocumentUploadService } from '../src/modules/documents/upload/document-upload.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.4.1 M-01 Initial Upload I/O Evidence & Late-Write Recovery (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let uploadService: DocumentUploadService;
  let storageService: DocumentStorageService;
  let orchestrator: UploadCleanupOrchestratorService;
  let claimService: UploadCleanupClaimService;
  let recoveryService: UploadCleanupRecoveryService;

  let orgId = '';
  let branchId = '';
  let ownerToken = '';
  let ownerUserId = '';

  const pdfBytes = Buffer.from('%PDF-1.7\n<< /M01 1 >>\n%%EOF\n');

  async function createSession(title: string, sizeBytes = 1024) {
    const res = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-branch-id', branchId)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title,
        originalFileName: `${title.replace(/\s+/g, '-').toLowerCase()}.pdf`,
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: sizeBytes,
      })
      .expect(201);
    const body = res.body as {
      id?: string;
      sessionId?: string;
      data?: { id?: string; sessionId?: string };
    };
    return (
      body.id ?? body.sessionId ?? body.data?.id ?? body.data?.sessionId ?? ''
    );
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    httpServer = app.getHttpServer() as HttpServer;
    prisma = app.get(PrismaService);
    uploadService = app.get(DocumentUploadService);
    storageService = app.get(DocumentStorageService);
    orchestrator = app.get(UploadCleanupOrchestratorService);
    claimService = app.get(UploadCleanupClaimService);
    recoveryService = app.get(UploadCleanupRecoveryService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `m01-owner-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'M01',
        organizationName: `Optica M01 ${suffix}`,
        branchName: 'M01 Main',
      })
      .expect(201);

    const regBody = reg.body as {
      data?: {
        accessToken: string;
        user?: { id: string };
        context?: { organizationId: string; activeBranchId?: string };
      };
      accessToken?: string;
      user?: { id: string };
      context?: { organizationId: string; activeBranchId?: string };
    };
    ownerToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
    ownerUserId = regBody.data?.user?.id ?? regBody.user?.id ?? '';
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';
    branchId =
      regBody.data?.context?.activeBranchId ??
      regBody.context?.activeBranchId ??
      '';
  });

  afterAll(async () => {
    await app.close();
  });

  it('1/2/3/4/8 — Tracks CLIENT_TIMEOUT and CONNECTION_LOST as UNCERTAIN_LATE_WRITE, retains tombstone when absent, cleans late object, and releases quota at most once', async () => {
    const sessionId = await createSession('Timeout Late Write');
    const usageBefore = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });

    const putSpy = jest
      .spyOn(storageService, 'putObject')
      .mockRejectedValueOnce(new StorageTimeoutError('S3 put timed out'));

    await expect(
      uploadService.uploadToSession({
        organizationId: orgId,
        branchId,
        actorUserId: ownerUserId,
        sessionId,
        stream: Readable.from([pdfBytes]),
      }),
    ).rejects.toThrow(StorageTimeoutError);
    putSpy.mockRestore();

    const attempt = await prisma.documentUploadAttempt.findFirstOrThrow({
      where: { uploadSessionId: sessionId },
      orderBy: { startedAt: 'desc' },
    });
    expect(attempt.ioOutcome).toBe('CLIENT_TIMEOUT');
    expect(attempt.ioCompletedAt).toBeNull();
    expect(attempt.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
    expect(attempt.cleanupPending).toBe(true);

    // Quota remains reserved while provider outcome is uncertain
    const sessionAfterTimeout =
      await prisma.documentUploadSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
    expect(sessionAfterTimeout.quotaReleased).toBe(false);
    expect(sessionAfterTimeout.cleanupPending).toBe(true);

    // Scenario 3: After grace period + verified object absence, session quota IS released once,
    // while attempt remains UNCERTAIN_LATE_WRITE with cleanupPending=true
    await prisma.documentUploadAttempt.update({
      where: { id: attempt.id },
      data: {
        ioStartedAt: new Date(Date.now() - 3_600_000),
        startedAt: new Date(Date.now() - 3_600_000),
        cleanupRetryEligibleAt: new Date(Date.now() - 10_000),
      },
    });
    await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 1,
      batchSize: 50,
    });

    const attemptAfterEarlyCleanup =
      await prisma.documentUploadAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });
    expect(attemptAfterEarlyCleanup.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
    expect(attemptAfterEarlyCleanup.cleanupPending).toBe(true);
    expect(attemptAfterEarlyCleanup.status).not.toBe('CLEANED');

    const sessionReleasedAfterGrace =
      await prisma.documentUploadSession.findUniqueOrThrow({
        where: { id: sessionId },
      });
    expect(sessionReleasedAfterGrace.quotaReleased).toBe(true);
    const usageAfterRelease =
      await prisma.documentStorageUsage.findUniqueOrThrow({
        where: { organizationId: orgId },
      });
    expect(usageAfterRelease.reservedBytes).toBe(
      usageBefore.reservedBytes - BigInt(1024),
    );

    // Scenario 4: Delayed object appears on storage while I/O is still uncertain -> discovered, deleted,
    // audit recorded without raw storageKey, and no second quota release occurs
    await storageService.putObject({
      key: attempt.storageKey,
      body: pdfBytes,
      contentType: 'application/pdf',
    });
    expect(await storageService.objectExists(attempt.storageKey)).toBe(true);

    await prisma.documentUploadAttempt.update({
      where: { id: attempt.id },
      data: {
        cleanupRetryEligibleAt: new Date(Date.now() - 10_000),
      },
    });

    await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 1,
      batchSize: 50,
    });

    expect(await storageService.objectExists(attempt.storageKey)).toBe(false);
    const stillUncertainAfterLateDelete =
      await prisma.documentUploadAttempt.findUniqueOrThrow({
        where: { id: attempt.id },
      });
    expect(stillUncertainAfterLateDelete.cleanupState).toBe(
      'UNCERTAIN_LATE_WRITE',
    );
    expect(stillUncertainAfterLateDelete.cleanupPending).toBe(true);

    const lateDeleteAudit = await prisma.auditLog.findFirst({
      where: {
        organizationId: orgId,
        action: 'STORAGE_OBJECT_DELETED',
        entityId: attempt.id,
      },
    });
    expect(lateDeleteAudit).toBeTruthy();
    expect(JSON.stringify(lateDeleteAudit?.metadata ?? {})).not.toContain(
      attempt.storageKey,
    );

    // Scenario 8: Duplicate cleanup runs do not double-release quota
    await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 1,
      batchSize: 50,
    });
    const sessionFinal = await prisma.documentUploadSession.findUniqueOrThrow({
      where: { id: sessionId },
    });
    expect(sessionFinal.quotaReleased).toBe(true);
    const usageFinal = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });
    expect(usageFinal.reservedBytes).toBe(
      usageBefore.reservedBytes - BigInt(1024),
    );

    // Scenario 2: Connection loss (ECONNRESET) produces CONNECTION_LOST
    const connSessionId = await createSession('Conn Loss Upload');
    const connSpy = jest
      .spyOn(storageService, 'putObject')
      .mockRejectedValueOnce(
        Object.assign(new Error('socket hang up'), { code: 'ECONNRESET' }),
      );
    await expect(
      uploadService.uploadToSession({
        organizationId: orgId,
        branchId,
        actorUserId: ownerUserId,
        sessionId: connSessionId,
        stream: Readable.from([pdfBytes]),
      }),
    ).rejects.toThrow();
    connSpy.mockRestore();

    const connAttempt = await prisma.documentUploadAttempt.findFirstOrThrow({
      where: { uploadSessionId: connSessionId },
    });
    expect(connAttempt.ioOutcome).toBe('CONNECTION_LOST');
    expect(connAttempt.ioCompletedAt).toBeNull();
    expect(connAttempt.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
    expect(connAttempt.cleanupPending).toBe(true);
  });

  it('5/6/7/9/10 — Preserves FAILED_RETRYABLE on delete error, protects committed DocumentVersion, blocks stale workers, and handles recovery retry & concurrent finalization', async () => {
    // Scenario 5 & 9: Delete failure sets FAILED_RETRYABLE and preserves tombstone + claim recovery
    const retrySessionId = await createSession('Retryable Delete');
    const retryKey = storageService.generateKey({
      organizationId: orgId,
      versionNumber: 1,
      extension: 'pdf',
    });
    await storageService.putObject({
      key: retryKey,
      body: pdfBytes,
      contentType: 'application/pdf',
    });
    const retryAttempt = await prisma.documentUploadAttempt.create({
      data: {
        organizationId: orgId,
        uploadSessionId: retrySessionId,
        leaseOwnerToken: randomUUID(),
        storageProvider: storageService.getProviderName(),
        storageKey: retryKey,
        status: 'FAILED',
        ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
        ioCompletedAt: new Date(),
        cleanupPending: true,
        cleanupState: 'PENDING_CLEANUP',
        startedAt: new Date(Date.now() - 3_600_000),
      },
    });

    const delSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockRejectedValueOnce(new Error('Transient delete failure'));
    const claimed = await claimService.claimEligibleAttempts({
      organizationId: orgId,
      batchSize: 10,
      cutoff: new Date(),
    });
    const targetClaim = claimed.find((c) => c.id === retryAttempt.id)!;
    expect(targetClaim).toBeDefined();

    const failOutcome =
      await recoveryService.recoverClaimedAttempt(targetClaim);
    expect(failOutcome).toBe('FAILED');
    delSpy.mockRestore();

    const failedAttempt = await prisma.documentUploadAttempt.findUniqueOrThrow({
      where: { id: retryAttempt.id },
    });
    expect(failedAttempt.cleanupState).toBe('FAILED_RETRYABLE');
    expect(failedAttempt.cleanupPending).toBe(true);

    // Scenario 6: Stale claim token cannot finalize or delete
    const staleClaim: typeof targetClaim = {
      ...targetClaim,
      cleanupClaimToken: 'stale-token-invalid',
    };
    const staleOutcome =
      await recoveryService.recoverClaimedAttempt(staleClaim);
    expect(staleOutcome).toBe('SKIPPED');
    expect(await storageService.objectExists(retryKey)).toBe(true);

    // Retry succeeds after eligibility window
    await prisma.documentUploadAttempt.update({
      where: { id: retryAttempt.id },
      data: { cleanupRetryEligibleAt: new Date(Date.now() - 10_000) },
    });
    const retryClaims = await claimService.claimEligibleAttempts({
      organizationId: orgId,
      batchSize: 10,
      cutoff: new Date(),
    });
    const retryTarget = retryClaims.find((c) => c.id === retryAttempt.id)!;
    expect(await recoveryService.recoverClaimedAttempt(retryTarget)).toBe(
      'CLEANED',
    );
    expect(await storageService.objectExists(retryKey)).toBe(false);

    // Scenario 7 & 10: Committed DocumentVersion protects its referenced storage object
    const docSessionId = await createSession('Protected Doc');
    const uploaded = await uploadService.uploadToSession({
      organizationId: orgId,
      branchId,
      actorUserId: ownerUserId,
      sessionId: docSessionId,
      stream: Readable.from([pdfBytes]),
    });
    const docRecord = await prisma.document.findUniqueOrThrow({
      where: { id: uploaded.documentId },
    });

    const existingAttempt = await prisma.documentUploadAttempt.findFirstOrThrow(
      {
        where: {
          uploadSessionId: docSessionId,
          storageKey: docRecord.storageKey,
        },
      },
    );
    await prisma.documentUploadAttempt.update({
      where: { id: existingAttempt.id },
      data: {
        status: 'ABORTED',
        cleanupPending: true,
        cleanupState: 'UNCERTAIN_LATE_WRITE',
        startedAt: new Date(Date.now() - 3_600_000),
      },
    });
    const protClaims = await claimService.claimEligibleAttempts({
      organizationId: orgId,
      batchSize: 10,
      cutoff: new Date(),
    });
    const protTarget = protClaims.find((c) => c.id === existingAttempt.id)!;
    expect(await recoveryService.recoverClaimedAttempt(protTarget)).toBe(
      'SKIPPED',
    );

    const protectedAttempt =
      await prisma.documentUploadAttempt.findUniqueOrThrow({
        where: { id: existingAttempt.id },
      });
    expect(protectedAttempt.cleanupState).toBe('PROTECTED_BY_VERSION');
    expect(protectedAttempt.cleanupPending).toBe(false);
    expect(await storageService.objectExists(docRecord.storageKey)).toBe(true);
  });

  it('Phase 6.4.4.1.3 — Covers CLIENT_ABORT & UNKNOWN_OUTCOME, >5 deferrals without claim exhaustion, FAILED_RETRYABLE quota lock, and concurrent recovery', async () => {
    for (const [label, err] of [
      [
        'CLIENT_ABORT',
        Object.assign(new Error('Aborted by client'), { name: 'AbortError' }),
      ],
      ['UNKNOWN_OUTCOME', new Error('Opaque upstream failure')],
    ] as const) {
      const sId = await createSession(`Uncertain ${label}`);
      const spy = jest
        .spyOn(storageService, 'putObject')
        .mockRejectedValueOnce(err);
      await expect(
        uploadService.uploadToSession({
          organizationId: orgId,
          branchId,
          actorUserId: ownerUserId,
          sessionId: sId,
          stream: Readable.from([pdfBytes]),
        }),
      ).rejects.toThrow();
      spy.mockRestore();

      const att = await prisma.documentUploadAttempt.findFirstOrThrow({
        where: { uploadSessionId: sId },
      });
      expect(att.ioOutcome).toBe(label);
      expect(att.ioCompletedAt).toBeNull();
      expect(att.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
      expect(att.cleanupPending).toBe(true);

      // Simulate 6 consecutive FAILED_RETRYABLE / grace deferrals -> must NOT exhaust session claim budget
      await prisma.documentUploadAttempt.update({
        where: { id: att.id },
        data: { cleanupState: 'FAILED_RETRYABLE', cleanupPending: true },
      });
      for (let i = 0; i < 6; i += 1) {
        const claims = await claimService.claimEligibleSessions({
          organizationId: orgId,
          batchSize: 10,
          cutoff: new Date(),
        });
        const target = claims.find((c) => c.id === sId);
        if (target) {
          const res = await recoveryService.recoverClaimedSession(target);
          expect(res.outcome).toBe('SKIPPED');
          expect(res.releasedBytes).toBe(0);
        }
      }
      const sessDeferred = await prisma.documentUploadSession.findUniqueOrThrow(
        {
          where: { id: sId },
        },
      );
      expect(sessDeferred.quotaReleased).toBe(false);
      expect(sessDeferred.cleanupAttemptCount).toBeLessThan(5);

      // Transition attempt back to UNCERTAIN_LATE_WRITE after grace -> concurrent recovery workers release quota once
      await prisma.documentUploadAttempt.update({
        where: { id: att.id },
        data: {
          cleanupState: 'UNCERTAIN_LATE_WRITE',
          ioStartedAt: new Date(Date.now() - 3_600_000),
          startedAt: new Date(Date.now() - 3_600_000),
        },
      });
      const [c1, c2] = await Promise.all([
        claimService.claimEligibleSessions({
          organizationId: orgId,
          batchSize: 10,
          cutoff: new Date(),
        }),
        claimService.claimEligibleSessions({
          organizationId: orgId,
          batchSize: 10,
          cutoff: new Date(),
        }),
      ]);
      const claimed = [...c1, ...c2].filter((c) => c.id === sId);
      expect(claimed).toHaveLength(1);
      const rec = await recoveryService.recoverClaimedSession(claimed[0]);
      expect(rec.outcome).toBe('CLEANED');
      expect(rec.releasedBytes).toBe(1024);

      const attAfter = await prisma.documentUploadAttempt.findUniqueOrThrow({
        where: { id: att.id },
      });
      expect(attAfter.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
      expect(attAfter.cleanupPending).toBe(true);
    }
  });
});
