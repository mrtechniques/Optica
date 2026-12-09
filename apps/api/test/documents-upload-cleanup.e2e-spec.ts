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
  });

  it('enforces platform RBAC on manual upload-cleanup endpoints', async () => {
    await request(httpServer)
      .get('/api/v1/platform/documents/upload-cleanup/eligibility')
      .expect(401);

    // PLATFORM_VIEWER can inspect eligibility and run dry-run
    await request(httpServer)
      .get('/api/v1/platform/documents/upload-cleanup/eligibility')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);

    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ organizationId: orgId })
      .expect(201);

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
});
