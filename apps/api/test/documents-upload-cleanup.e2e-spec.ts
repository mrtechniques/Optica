import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { UploadCleanupClaimService } from '../src/modules/documents/cleanup/upload-cleanup-claim.service';
import { UploadCleanupOrchestratorService } from '../src/modules/documents/cleanup/upload-cleanup-orchestrator.service';
import { UploadCleanupRecoveryService } from '../src/modules/documents/cleanup/upload-cleanup-recovery.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';

type HttpServer = Parameters<typeof request>[0];

describe('Upload Cleanup & Recovery Concurrency & RBAC (Module 19 Phase 6.2 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let claimService: UploadCleanupClaimService;
  let orchestrator: UploadCleanupOrchestratorService;
  let recoveryService: UploadCleanupRecoveryService;
  let storageService: DocumentStorageService;
  let quotaService: StorageQuotaService;

  let orgId = '';
  let superAdminToken = '';
  let viewerToken = '';

  const bootstrapSecret =
    process.env.PLATFORM_BOOTSTRAP_SECRET || 'optica-e2e-bootstrap-secret';

  beforeAll(async () => {
    process.env.PLATFORM_BOOTSTRAP_SECRET = bootstrapSecret;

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
    jwtService = app.get(JwtService);
    claimService = app.get(UploadCleanupClaimService);
    orchestrator = app.get(UploadCleanupOrchestratorService);
    recoveryService = app.get(UploadCleanupRecoveryService);
    storageService = app.get(DocumentStorageService);
    quotaService = app.get(StorageQuotaService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p62-org-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P62',
        organizationName: `Optica P62 ${suffix}`,
        branchName: 'P62 HQ',
      })
      .expect(201);
    const regBody = reg.body as {
      data?: { context?: { organizationId: string } };
      context?: { organizationId: string };
    };
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';

    const configService = app.get(ConfigService);
    const jwtSecret =
      configService.get<string>('auth.jwtAccessSecret') ??
      process.env.JWT_ACCESS_SECRET ??
      'optica-dev-access-secret-not-for-production';

    // Ensure platform super admin & viewer tokens
    const existingAdmin = await prisma.platformAdministrator.findFirst({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    });
    if (existingAdmin) {
      const sess = await prisma.platformSession.create({
        data: {
          adminId: existingAdmin.id,
          refreshToken: `p62-${suffix}`,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      });
      superAdminToken = jwtService.sign(
        {
          sub: existingAdmin.id,
          email: existingAdmin.email,
          sessionId: sess.id,
          role: existingAdmin.role,
          tokenScope: 'PLATFORM',
          type: 'platform_access',
        },
        {
          secret: jwtSecret,
          expiresIn: '15m',
        },
      );
    } else {
      const boot = await request(httpServer)
        .post('/api/v1/platform/auth/bootstrap')
        .send({
          bootstrapSecret,
          email: `p62-super-${suffix}@optica.in`,
          fullName: 'P62 Super Admin',
          password: 'PlatformPass#2026Secure',
        })
        .expect(201);
      superAdminToken = (boot.body as { accessToken: string }).accessToken;
    }

    const inviteRes = await request(httpServer)
      .post('/api/v1/platform/administrators/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: `p62-viewer-${suffix}@optica.in`,
        fullName: 'P62 Viewer',
        role: 'PLATFORM_VIEWER',
      })
      .expect(201);
    const acceptRes = await request(httpServer)
      .post('/api/v1/platform/auth/accept-invite')
      .send({
        token: (inviteRes.body as { inviteToken: string }).inviteToken,
        password: 'ViewerPass#2026Secure',
      })
      .expect(201);
    viewerToken = (acceptRes.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('cleans expired sessions/attempts, protects active/referenced records, and prevents double quota release', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    const futureDate = new Date(Date.now() + 60 * 60_000);

    await quotaService.reserveStorage(orgId, 4096);
    const usageBefore = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });

    // 1. Expired RESERVED session
    const expiredReservedKey = `${orgId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: expiredReservedKey,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });
    const expiredReserved = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: expiredReservedKey,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(1024),
        status: 'RESERVED',
        expiresAt: oldCutoff,
      },
    });

    // 2. Expired UPLOADING session
    const expiredUploading = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(1024),
        status: 'UPLOADING',
        leaseOwnerToken: randomUUID(),
        leaseExpiresAt: oldCutoff,
        expiresAt: futureDate,
      },
    });

    // 3. Protected active UPLOADING session (must NOT be cleaned)
    const activeUploading = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(1024),
        status: 'UPLOADING',
        leaseOwnerToken: randomUUID(),
        leaseExpiresAt: futureDate,
        expiresAt: futureDate,
      },
    });

    // 4. Abandoned cleanupPending attempt with real LocalStorageProvider object
    const attemptKey = `${orgId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: attemptKey,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });
    const abandonedAttempt = await prisma.documentUploadAttempt.create({
      data: {
        organizationId: orgId,
        uploadSessionId: expiredUploading.id,
        leaseOwnerToken: randomUUID(),
        storageProvider: 'local',
        storageKey: attemptKey,
        status: 'ABORTED',
        cleanupPending: true,
        ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
        ioCompletedAt: new Date(),
        startedAt: oldCutoff,
      },
    });

    const summary = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 50,
    });

    expect(summary.cleanedSessions).toBeGreaterThanOrEqual(2);
    expect(summary.cleanedAttempts).toBeGreaterThanOrEqual(1);
    expect(summary.releasedQuotaBytes).toBe(2048);

    // Physical objects removed
    expect(await storageService.objectExists(expiredReservedKey)).toBe(false);
    expect(await storageService.objectExists(attemptKey)).toBe(false);

    // Active session preserved
    const activeAfter = await prisma.documentUploadSession.findUniqueOrThrow({
      where: { id: activeUploading.id },
    });
    expect(activeAfter.status).toBe('UPLOADING');
    expect(activeAfter.quotaReleased).toBe(false);

    // Attempt marked CLEANED
    const attemptAfter = await prisma.documentUploadAttempt.findUniqueOrThrow({
      where: { id: abandonedAttempt.id },
    });
    expect(attemptAfter.status).toBe('CLEANED');
    expect(attemptAfter.cleanupPending).toBe(false);

    // Re-running cleanup is idempotent and does NOT double-release quota
    const secondSummary = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 50,
    });
    expect(secondSummary.releasedQuotaBytes).toBe(0);

    const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });
    expect(usageAfter.reservedBytes).toBe(
      usageBefore.reservedBytes - BigInt(2048),
    );
    expect(
      (
        await prisma.documentUploadSession.findUniqueOrThrow({
          where: { id: expiredReserved.id },
        })
      ).quotaReleased,
    ).toBe(true);
  });

  it('prevents concurrent claim collisions via FOR UPDATE SKIP LOCKED and blocks stale worker finalization after claim takeover', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    const sessionA = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(512),
        status: 'RESERVED',
        expiresAt: oldCutoff,
      },
    });
    const sessionB = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(512),
        status: 'RESERVED',
        expiresAt: oldCutoff,
      },
    });

    // Two concurrent workers claiming batchSize=1 each
    const [claim1, claim2] = await Promise.all([
      claimService.claimEligibleSessions({
        organizationId: orgId,
        batchSize: 1,
        cutoff: new Date(Date.now() - 15 * 60_000),
      }),
      claimService.claimEligibleSessions({
        organizationId: orgId,
        batchSize: 1,
        cutoff: new Date(Date.now() - 15 * 60_000),
      }),
    ]);

    expect(claim1).toHaveLength(1);
    expect(claim2).toHaveLength(1);
    expect(claim1[0].id).not.toBe(claim2[0].id);
    expect([sessionA.id, sessionB.id]).toContain(claim1[0].id);
    expect([sessionA.id, sessionB.id]).toContain(claim2[0].id);

    // Simulate claim1 expiring -> Worker C takes over claim1[0]
    await prisma.documentUploadSession.update({
      where: { id: claim1[0].id },
      data: { cleanupClaimExpiresAt: new Date(Date.now() - 5_000) },
    });

    const takeover = await claimService.claimEligibleSessions({
      organizationId: orgId,
      batchSize: 1,
      cutoff: new Date(Date.now() - 15 * 60_000),
    });
    expect(takeover).toHaveLength(1);
    expect(takeover[0].id).toBe(claim1[0].id);
    expect(takeover[0].recoveredStaleClaim).toBe(true);
    expect(takeover[0].cleanupClaimToken).not.toBe(claim1[0].cleanupClaimToken);

    // Stale Worker 1 cannot finalize after Worker C took over
    const staleFinalized = await claimService.finalizeSessionSuccess({
      sessionId: claim1[0].id,
      claimToken: claim1[0].cleanupClaimToken,
      markExpired: true,
    });
    expect(staleFinalized).toBe(false);

    // Newer Worker C CAN finalize
    const freshFinalized = await claimService.finalizeSessionSuccess({
      sessionId: takeover[0].id,
      claimToken: takeover[0].cleanupClaimToken,
      markExpired: true,
    });
    expect(freshFinalized).toBe(true);

    // Mark test-only synthetic sessions as quotaReleased so later tests have clean quota state
    await prisma.documentUploadSession.updateMany({
      where: { id: { in: [sessionA.id, sessionB.id] } },
      data: { quotaReleased: true },
    });
  });

  it('enforces platform RBAC on manual upload-cleanup endpoints', async () => {
    await request(httpServer)
      .get('/api/v1/platform/documents/upload-cleanup/eligibility')
      .expect(401);

    // PLATFORM_VIEWER can inspect eligibility (200) but cannot run dry-run (403)
    await request(httpServer)
      .get('/api/v1/platform/documents/upload-cleanup/eligibility')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);

    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ organizationId: orgId })
      .expect(403);

    // PLATFORM_VIEWER cannot enqueue cleanup (403)
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/enqueue')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ organizationId: orgId })
      .expect(403);

    // SUPER_ADMIN enqueue fails explicitly with 503 when DOCUMENT_UPLOAD_CLEANUP_ENABLED=false
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/enqueue')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ organizationId: orgId })
      .expect(503);
  });

  it('supports conditional claim renewal, blocks stale renewal/deletion, and prevents concurrent attempt claim collisions', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    const dummySess = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(100),
        status: 'EXPIRED',
        quotaReleased: true,
        expiresAt: oldCutoff,
      },
    });

    const attKey = `${orgId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: attKey,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });

    const attempt = await prisma.documentUploadAttempt.create({
      data: {
        organizationId: orgId,
        uploadSessionId: dummySess.id,
        leaseOwnerToken: randomUUID(),
        storageProvider: 'local',
        storageKey: attKey,
        status: 'ABORTED',
        cleanupPending: true,
        ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
        ioCompletedAt: new Date(),
        startedAt: oldCutoff,
      },
    });

    // Two workers race to claim the same single attempt
    const [aClaim1, aClaim2] = await Promise.all([
      claimService.claimEligibleAttempts({
        organizationId: orgId,
        batchSize: 1,
        cutoff: new Date(Date.now() - 15 * 60_000),
        claimTtlMs: 5_000,
      }),
      claimService.claimEligibleAttempts({
        organizationId: orgId,
        batchSize: 1,
        cutoff: new Date(Date.now() - 15 * 60_000),
        claimTtlMs: 5_000,
      }),
    ]);
    const winner = aClaim1.length === 1 ? aClaim1[0] : aClaim2[0];
    const loser = aClaim1.length === 1 ? aClaim2 : aClaim1;
    expect(winner).toBeDefined();
    expect(winner.id).toBe(attempt.id);
    expect(loser).toHaveLength(0);

    // Current owner can renew; stale token cannot renew
    expect(
      await claimService.renewAttemptClaim(
        winner.id,
        winner.cleanupClaimToken,
        5_000,
      ),
    ).toBe(true);
    expect(
      await claimService.renewAttemptClaim(winner.id, 'stale-token', 5_000),
    ).toBe(false);

    // Expire winner's claim -> Worker B takes over
    await prisma.documentUploadAttempt.update({
      where: { id: winner.id },
      data: { cleanupClaimExpiresAt: new Date(Date.now() - 5_000) },
    });
    const takeover = await claimService.claimEligibleAttempts({
      organizationId: orgId,
      batchSize: 1,
      cutoff: new Date(Date.now() - 15 * 60_000),
      claimTtlMs: 5_000,
    });
    expect(takeover).toHaveLength(1);
    expect(takeover[0].recoveredStaleClaim).toBe(true);

    // Stale original worker resumes after takeover -> must NOT delete physical object
    const deleteSpy = jest.spyOn(storageService, 'deleteObject');
    const staleOutcome = await recoveryService.recoverClaimedAttempt(winner);
    expect(staleOutcome).toBe('SKIPPED');
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(await storageService.objectExists(attKey)).toBe(true);
    deleteSpy.mockRestore();

    // New owner completes cleanup
    const freshOutcome = await recoveryService.recoverClaimedAttempt(
      takeover[0],
    );
    expect(freshOutcome).toBe('CLEANED');
    expect(await storageService.objectExists(attKey)).toBe(false);
  });

  it('renews claims automatically during batches exceeding claimTtlMs', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    const key = `${orgId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });
    await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: key,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(256),
        status: 'RESERVED',
        expiresAt: oldCutoff,
      },
    });

    const origDelete = storageService.deleteObject.bind(storageService);
    const slowSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockImplementation(async (k: string) => {
        // Exceeds 180ms claimTtlMs, kept alive by 60ms renewal loop
        await new Promise((r) => setTimeout(r, 260));
        return origDelete(k);
      });

    const summary = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 10,
      claimTtlMs: 180,
    });
    slowSpy.mockRestore();

    expect(summary.cleanedSessions).toBeGreaterThanOrEqual(1);
    expect(await storageService.objectExists(key)).toBe(false);
  });

  it('handles storage failures (permission, timeout, existence-check failure, DB finalization failure) and missing objects safely', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    const dummySess = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(100),
        status: 'EXPIRED',
        quotaReleased: true,
        expiresAt: oldCutoff,
      },
    });

    const failKey = `${orgId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: failKey,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });
    const att = await prisma.documentUploadAttempt.create({
      data: {
        organizationId: orgId,
        uploadSessionId: dummySess.id,
        leaseOwnerToken: randomUUID(),
        storageProvider: 'local',
        storageKey: failKey,
        status: 'FAILED',
        cleanupPending: true,
        ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
        ioCompletedAt: new Date(),
        startedAt: oldCutoff,
      },
    });

    // 1. Permission error (EACCES) preserves cleanupPending=true
    const permSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockRejectedValueOnce(new Error('EACCES: permission denied'));
    const failRes = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 10,
    });
    permSpy.mockRestore();
    expect(failRes.failedCount).toBeGreaterThanOrEqual(1);
    const afterPermErr = await prisma.documentUploadAttempt.findUniqueOrThrow({
      where: { id: att.id },
    });
    expect(afterPermErr.cleanupPending).toBe(true);
    expect(afterPermErr.lastCleanupError).toBe('STORAGE_DELETE_FAILED');

    // 2. Object existence verification fails after deleteObject -> preserves cleanupPending=true
    const existsSpy = jest
      .spyOn(storageService, 'objectExists')
      .mockResolvedValueOnce(true);
    const verifyFailRes = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 10,
    });
    existsSpy.mockRestore();
    expect(verifyFailRes.failedCount).toBeGreaterThanOrEqual(1);
    expect(
      (
        await prisma.documentUploadAttempt.findUniqueOrThrow({
          where: { id: att.id },
        })
      ).cleanupPending,
    ).toBe(true);

    // 3. Physical deletion succeeds, DB finalization fails -> retry sees missing object and succeeds idempotently
    const finalizeSpy = jest
      .spyOn(claimService, 'finalizeAttemptSuccess')
      .mockRejectedValueOnce(new Error('Simulated DB disconnect'));
    await expect(
      orchestrator.executeCleanupBatch({
        organizationId: orgId,
        gracePeriodMinutes: 15,
        batchSize: 10,
      }),
    ).rejects.toThrow(/Simulated DB disconnect/);
    finalizeSpy.mockRestore();
    expect(await storageService.objectExists(failKey)).toBe(false);

    // Clear stale claim expiry to simulate next worker recovery after DB outage
    await prisma.documentUploadAttempt.update({
      where: { id: att.id },
      data: { cleanupClaimExpiresAt: new Date(Date.now() - 1_000) },
    });
    const retryRes = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 10,
    });
    expect(retryRes.cleanedAttempts).toBe(1);
    const finalAtt = await prisma.documentUploadAttempt.findUniqueOrThrow({
      where: { id: att.id },
    });
    expect(finalAtt.status).toBe('CLEANED');
    expect(finalAtt.cleanupPending).toBe(false);
  });

  it('handles in-flight physical deletion race deterministically without corrupting newer claims or keys', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    const keyA = `${orgId}/2026/12/${randomUUID()}.pdf`;
    const keyB = `${orgId}/2026/12/${randomUUID()}.pdf`;
    expect(keyA).not.toBe(keyB);

    await storageService.putObject({
      key: keyA,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });
    await storageService.putObject({
      key: keyB,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });

    const sess = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: keyA,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(128),
        status: 'EXPIRED',
        quotaReleased: true,
        expiresAt: oldCutoff,
      },
    });
    const attemptA = await prisma.documentUploadAttempt.create({
      data: {
        organizationId: orgId,
        uploadSessionId: sess.id,
        leaseOwnerToken: randomUUID(),
        storageProvider: 'local',
        storageKey: keyA,
        status: 'ABORTED',
        cleanupPending: true,
        ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
        ioCompletedAt: new Date(),
        startedAt: oldCutoff,
      },
    });
    await prisma.documentUploadAttempt.create({
      data: {
        organizationId: orgId,
        uploadSessionId: sess.id,
        leaseOwnerToken: randomUUID(),
        storageProvider: 'local',
        storageKey: keyB,
        status: 'ACTIVE',
        startedAt: new Date(),
      },
    });

    const [workerAClaim] = await claimService.claimEligibleAttempts({
      organizationId: orgId,
      batchSize: 1,
      cutoff: new Date(Date.now() - 15 * 60_000),
      claimTtlMs: 5_000,
    });
    expect(workerAClaim.id).toBe(attemptA.id);

    // Pause Worker A mid-flight inside deleteObject
    let releaseDelete!: () => void;
    let enteredDelete!: () => void;
    const deleteEnteredPromise = new Promise<void>((r) => {
      enteredDelete = r;
    });
    const deleteGate = new Promise<void>((r) => {
      releaseDelete = r;
    });

    const origDelete = storageService.deleteObject.bind(storageService);
    const spy = jest
      .spyOn(storageService, 'deleteObject')
      .mockImplementationOnce(async (k: string) => {
        enteredDelete();
        await deleteGate;
        return origDelete(k);
      });

    const workerAPromise = recoveryService.recoverClaimedAttempt(workerAClaim);
    await deleteEnteredPromise;

    // Expire Worker A's claim while deleteObject is in-flight -> Worker B takes over
    await prisma.documentUploadAttempt.update({
      where: { id: attemptA.id },
      data: { cleanupClaimExpiresAt: new Date(Date.now() - 1_000) },
    });
    const [workerBClaim] = await claimService.claimEligibleAttempts({
      organizationId: orgId,
      batchSize: 1,
      cutoff: new Date(Date.now() - 15 * 60_000),
      claimTtlMs: 5_000,
    });
    expect(workerBClaim.id).toBe(attemptA.id);
    expect(workerBClaim.cleanupClaimToken).not.toBe(
      workerAClaim.cleanupClaimToken,
    );

    // Let Worker A's in-flight delete finish -> Worker A's finalization & failure-release must both be blocked
    releaseDelete();
    const workerAOutcome = await workerAPromise;
    spy.mockRestore();
    expect(workerAOutcome).toBe('SKIPPED');
    expect(
      await claimService.recordAttemptFailure({
        attemptId: attemptA.id,
        claimToken: workerAClaim.cleanupClaimToken,
        errorMessage: 'stale release',
      }),
    ).toBe(false);

    // Worker B's claim is intact and duplicate deleteObject on keyA is idempotent
    const workerBOutcome =
      await recoveryService.recoverClaimedAttempt(workerBClaim);
    expect(workerBOutcome).toBe('CLEANED');
    expect(await storageService.objectExists(keyA)).toBe(false);
    // Distinct ACTIVE attempt keyB remains untouched
    expect(await storageService.objectExists(keyB)).toBe(true);
  });

  it('recovers unreleased quota atomically and handles storage timeout/unavailable without false quota release', async () => {
    const oldCutoff = new Date(Date.now() - 60 * 60_000);
    await quotaService.reserveStorage(orgId, 2048);
    const usageStart = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });

    // 1. Storage timeout/unavailable does NOT release quota
    const timeoutKey = `${orgId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: timeoutKey,
      body: Buffer.from('%PDF-1.7\n%%EOF\n'),
      contentType: 'application/pdf',
    });
    const timeoutSess = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: timeoutKey,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(1024),
        status: 'RESERVED',
        expiresAt: oldCutoff,
      },
    });

    const timeoutSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockRejectedValueOnce(new Error('ETIMEDOUT: storage timeout'));
    const timeoutRes = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 10,
    });
    timeoutSpy.mockRestore();
    expect(timeoutRes.failedCount).toBe(1);
    expect(timeoutRes.releasedQuotaBytes).toBe(0);
    const afterTimeoutUsage =
      await prisma.documentStorageUsage.findUniqueOrThrow({
        where: { organizationId: orgId },
      });
    expect(afterTimeoutUsage.reservedBytes).toBe(usageStart.reservedBytes);

    // Quota release failure rolls back DB finalization atomically, then retry succeeds once
    const quotaFailSpy = jest
      .spyOn(quotaService, 'releaseReservationForSession')
      .mockRejectedValueOnce(new Error('Simulated quota tx failure'));
    await expect(
      orchestrator.executeCleanupBatch({
        organizationId: orgId,
        gracePeriodMinutes: 15,
        batchSize: 10,
      }),
    ).rejects.toThrow(/Simulated quota tx failure/);
    quotaFailSpy.mockRestore();

    // Clear claim expiry for immediate recovery retry
    await prisma.documentUploadSession.update({
      where: { id: timeoutSess.id },
      data: { cleanupClaimExpiresAt: new Date(Date.now() - 1_000) },
    });
    const recoverRes = await orchestrator.executeCleanupBatch({
      organizationId: orgId,
      gracePeriodMinutes: 15,
      batchSize: 10,
    });
    expect(recoverRes.releasedQuotaBytes).toBe(1024);

    // 2. Stranded finalized EXPIRED session (quotaCommitted=false, quotaReleased=false) is still recoverable
    const strandedSess = await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(1024),
        status: 'EXPIRED',
        cleanupPending: false,
        quotaCommitted: false,
        quotaReleased: false,
        expiresAt: oldCutoff,
      },
    });

    const [c1, c2] = await Promise.all([
      orchestrator.executeCleanupBatch({
        organizationId: orgId,
        gracePeriodMinutes: 15,
        batchSize: 10,
      }),
      orchestrator.executeCleanupBatch({
        organizationId: orgId,
        gracePeriodMinutes: 15,
        batchSize: 10,
      }),
    ]);
    expect(c1.releasedQuotaBytes + c2.releasedQuotaBytes).toBe(1024);

    const usageEnd = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });
    expect(usageEnd.reservedBytes).toBe(
      usageStart.reservedBytes - BigInt(2048),
    );
    expect(
      (
        await prisma.documentUploadSession.findUniqueOrThrow({
          where: { id: strandedSess.id },
        })
      ).quotaReleased,
    ).toBe(true);
  });
});
