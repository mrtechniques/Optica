import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import * as path from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { PlatformAuditService } from '../src/modules/platform/platform-audit.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';

type HttpServer = Parameters<typeof request>[0];

describe('Authoritative Quota Correction & Concurrency Safety (Module 19 Phase 6.4.1 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let quotaService: StorageQuotaService;
  let platformAudit: PlatformAuditService;

  let orgId = '';
  let org2Id = '';
  let tenantToken = '';
  let superAdminToken = '';
  let platformAdminToken = '';
  let supportToken = '';
  let viewerToken = '';

  const pdfBytes = Buffer.from('%PDF-1.7\n<< /Quota641 1 >>\n%%EOF\n');
  const pdfSha256 = createHash('sha256').update(pdfBytes).digest('hex');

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
    jwtService = app.get(JwtService);
    quotaService = app.get(StorageQuotaService);
    platformAudit = app.get(PlatformAuditService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p641-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P641',
        organizationName: `Optica P641 ${suffix}`,
        branchName: 'P641 HQ',
      })
      .expect(201);
    const regBody = reg.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tenantToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';

    const reg2 = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p641-org2-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner2',
        lastName: 'P641',
        organizationName: `Optica P641 Two ${suffix}`,
        branchName: 'P641 HQ2',
      })
      .expect(201);
    const reg2Body = reg2.body as {
      data?: { context?: { organizationId: string } };
      context?: { organizationId: string };
    };
    org2Id =
      reg2Body.data?.context?.organizationId ??
      reg2Body.context?.organizationId ??
      '';

    const configService = app.get(ConfigService);
    const jwtSecret =
      configService.get<string>('auth.jwtAccessSecret') ??
      'optica-dev-access-secret-not-for-production';
    const bootstrapSecret =
      process.env.PLATFORM_BOOTSTRAP_SECRET || 'optica-e2e-bootstrap-secret';

    const existingSuper = await prisma.platformAdministrator.findFirst({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    });
    if (existingSuper) {
      const s = await prisma.platformSession.create({
        data: {
          adminId: existingSuper.id,
          refreshToken: `p641-sa-${suffix}`,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      });
      superAdminToken = jwtService.sign(
        {
          sub: existingSuper.id,
          email: existingSuper.email,
          sessionId: s.id,
          role: 'SUPER_ADMIN',
          tokenScope: 'PLATFORM',
          type: 'platform_access',
        },
        { secret: jwtSecret, expiresIn: '15m' },
      );
    } else {
      const boot = await request(httpServer)
        .post('/api/v1/platform/auth/bootstrap')
        .send({
          bootstrapSecret,
          email: `p641-sa-${suffix}@optica.in`,
          fullName: 'P641 SA',
          password: 'PlatformPass#2026Secure',
        })
        .expect(201);
      superAdminToken = (boot.body as { accessToken: string }).accessToken;
    }

    const inviteRole = async (
      role: 'PLATFORM_ADMIN' | 'PLATFORM_SUPPORT' | 'PLATFORM_VIEWER',
    ) => {
      const inv = await request(httpServer)
        .post('/api/v1/platform/administrators/invite')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          email: `p641-${role.toLowerCase()}-${suffix}@optica.in`,
          fullName: `P641 ${role}`,
          role,
        })
        .expect(201);
      const acc = await request(httpServer)
        .post('/api/v1/platform/auth/accept-invite')
        .send({
          token: (inv.body as { inviteToken: string }).inviteToken,
          password: 'PlatformPass#2026Secure',
        })
        .expect(201);
      return (acc.body as { accessToken: string }).accessToken;
    };

    platformAdminToken = await inviteRole('PLATFORM_ADMIN');
    supportToken = await inviteRole('PLATFORM_SUPPORT');
    viewerToken = await inviteRole('PLATFORM_VIEWER');
  });

  afterAll(async () => {
    await app.close();
  });

  it('previews, validates freshness/confirm/reason, executes atomically with audit & snapshot preservation, and handles idempotency/rollback', async () => {
    // Seed subscription & historical snapshot
    const plan = await prisma.subscriptionPlan.create({
      data: {
        code: `P641_PLAN_${Date.now().toString(36)}`,
        name: 'P641 Plan',
        monthlyPrice: 999,
        annualPrice: 9999,
        maxStorageMb: 500,
      },
    });
    const sub = await prisma.subscription.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        planId: plan.id,
        status: 'ACTIVE',
      },
      update: {
        planId: plan.id,
        status: 'ACTIVE',
      },
    });
    const histSnap = await prisma.subscriptionUsageSnapshot.create({
      data: {
        subscriptionId: sub.id,
        organizationId: orgId,
        storageUsedMb: 99,
        capturedAt: new Date(Date.now() - 86400_000),
      },
    });

    // Seed documents (active 400 + archived 600) + outstanding EXPIRED reservation (250) + stale usage row
    const key1 = `${orgId}/2026/12/${randomUUID()}.pdf`;
    const key2 = `${orgId}/2026/12/${randomUUID()}.pdf`;
    const doc1 = await prisma.document.create({
      data: {
        organizationId: orgId,
        documentNumber: `P641-1-${Date.now()}`,
        title: 'Active Doc',
        categoryCode: 'GENERAL',
        documentType: 'PDF',
        mimeType: 'application/pdf',
        originalFileName: 'a.pdf',
        storedFileName: path.basename(key1),
        storageProvider: 'local',
        storageKey: key1,
        fileSizeBytes: BigInt(400),
        checksumSha256: pdfSha256,
        status: 'AVAILABLE',
        scanStatus: 'CLEAN',
        legalHold: true,
        versions: {
          create: {
            versionNumber: 1,
            storageProvider: 'local',
            storageKey: key1,
            originalFileName: 'a.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: BigInt(400),
            checksumSha256: pdfSha256,
          },
        },
      },
    });
    await prisma.document.create({
      data: {
        organizationId: orgId,
        documentNumber: `P641-2-${Date.now()}`,
        title: 'Archived Doc',
        categoryCode: 'GENERAL',
        documentType: 'PDF',
        mimeType: 'application/pdf',
        originalFileName: 'b.pdf',
        storedFileName: path.basename(key2),
        storageProvider: 'local',
        storageKey: key2,
        fileSizeBytes: BigInt(600),
        checksumSha256: pdfSha256,
        status: 'ARCHIVED',
        archivedAt: new Date(),
        scanStatus: 'CLEAN',
        versions: {
          create: {
            versionNumber: 1,
            storageProvider: 'local',
            storageKey: key2,
            originalFileName: 'b.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: BigInt(600),
            checksumSha256: pdfSha256,
          },
        },
      },
    });
    await prisma.documentUploadSession.create({
      data: {
        organizationId: orgId,
        storageProvider: 'local',
        storageKey: `${orgId}/2026/12/${randomUUID()}.pdf`,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(250),
        status: 'EXPIRED',
        quotaCommitted: false,
        quotaReleased: false,
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });
    await prisma.documentStorageUsage.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        usedBytes: BigInt(10),
        reservedBytes: BigInt(10),
        archivedBytes: BigInt(0),
        fileCount: 99,
      },
      update: {
        usedBytes: BigInt(10),
        reservedBytes: BigInt(10),
        archivedBytes: BigInt(0),
        fileCount: 99,
      },
    });

    // 1. Preview (non-destructive)
    const prevRes = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    const prev = prevRes.body as {
      reportId: string;
      expectedUsedBytes: string;
      expectedReservedBytes: string;
      expectedArchivedBytes: string;
      expectedFileCount: number;
      hasDrift: boolean;
    };
    expect(prev.expectedUsedBytes).toBe('1000');
    expect(prev.expectedReservedBytes).toBe('250');
    expect(prev.expectedArchivedBytes).toBe('600');
    expect(prev.expectedFileCount).toBe(2);
    expect(prev.hasDrift).toBe(true);

    // 2. Reject missing confirmCorrection, missing reason, and dryRun=true does not mutate
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: prev.reportId,
        dryRun: false,
        confirmCorrection: false,
        reason: 'Fix drift',
      })
      .expect(400);

    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: prev.reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: ' ',
      })
      .expect(400);

    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: prev.reportId,
        dryRun: true,
      })
      .expect(201);
    expect(
      (
        await prisma.documentStorageUsage.findUniqueOrThrow({
          where: { organizationId: orgId },
        })
      ).usedBytes,
    ).toBe(BigInt(10));

    // 3. Audit failure rolls back quota correction atomically
    const auditSpy = jest
      .spyOn(platformAudit, 'recordWithTransaction')
      .mockRejectedValueOnce(new Error('Simulated audit DB failure'));
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: prev.reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Rollback test',
        idempotencyKey: 'idem-rollback-1',
      })
      .expect(500);
    auditSpy.mockRestore();
    expect(
      (
        await prisma.documentStorageUsage.findUniqueOrThrow({
          where: { organizationId: orgId },
        })
      ).usedBytes,
    ).toBe(BigInt(10));

    // 4. Successful correction + duplicate idempotency replay
    const exec1 = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: prev.reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Phase 6.4.1 verified correction',
        idempotencyKey: 'idem-exec-1',
      })
      .expect(201);
    expect((exec1.body as { status: string }).status).toBe('COMPLETED');

    const exec2 = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: prev.reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Phase 6.4.1 verified correction',
        idempotencyKey: 'idem-exec-1',
      })
      .expect(201);
    expect((exec2.body as { idempotentReplay: boolean }).idempotentReplay).toBe(
      true,
    );

    const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgId },
    });
    expect(usageAfter.usedBytes).toBe(BigInt(1000));
    expect(usageAfter.reservedBytes).toBe(BigInt(250));
    expect(usageAfter.archivedBytes).toBe(BigInt(600));
    expect(usageAfter.fileCount).toBe(2);

    // Historical snapshot preserved untouched, new snapshot appended
    const histAfter = await prisma.subscriptionUsageSnapshot.findUniqueOrThrow({
      where: { id: histSnap.id },
    });
    expect(histAfter.storageUsedMb).toBe(99);
    const snapCount = await prisma.subscriptionUsageSnapshot.count({
      where: { subscriptionId: sub.id },
    });
    expect(snapCount).toBe(2);

    // Legal hold and document records untouched
    expect(
      (await prisma.document.findUniqueOrThrow({ where: { id: doc1.id } }))
        .legalHold,
    ).toBe(true);

    // 5. No-drift correction returns NO_OP; stale preview rejected (409)
    const prev2 = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    const noopRes = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: (prev2.body as { reportId: string }).reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'No drift check',
        idempotencyKey: 'idem-noop-1',
      })
      .expect(201);
    expect((noopRes.body as { status: string }).status).toBe('NO_OP');

    // Mutate expected reservedBytes via new reservation -> old preview is stale (409)
    const prev3 = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    await quotaService.reserveStorage(orgId, 128);
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: (prev3.body as { reportId: string }).reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Should fail stale',
        idempotencyKey: 'idem-stale-1',
      })
      .expect(409);
  });

  it('serializes concurrent quota reservations and corrections via shared DocumentStorageUsage lock and enforces RBAC', async () => {
    // Concurrent reserveStorage + preview/execute on org2
    const p1 = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ organizationId: org2Id })
      .expect(201);
    const reportId = (p1.body as { reportId: string }).reportId;

    await Promise.all([
      quotaService.reserveStorage(org2Id, 512),
      request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: org2Id,
          previewReportId: reportId,
          dryRun: false,
          confirmCorrection: true,
          reason: 'Concurrent race test',
          idempotencyKey: 'idem-race-1',
        }),
    ]);

    const usage2 = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: org2Id },
    });
    expect(usage2.reservedBytes).toBe(BigInt(512));

    // Authorization checks: VIEWER preview 201, execute 403; SUPPORT execute 403; Tenant 401
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ organizationId: org2Id })
      .expect(201);
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        organizationId: org2Id,
        previewReportId: reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Viewer attempt',
      })
      .expect(403);
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({
        organizationId: org2Id,
        previewReportId: reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Support attempt',
      })
      .expect(403);
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        organizationId: org2Id,
        previewReportId: reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Tenant attempt',
      })
      .expect(401);
  });
});
