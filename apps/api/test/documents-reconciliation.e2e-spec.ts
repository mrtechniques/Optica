import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { createHash, randomUUID } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationEngineService } from '../src/modules/documents/reconciliation/reconciliation-engine.service';
import { StorageConfigService } from '../src/modules/documents/storage/storage-config.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';

type HttpServer = Parameters<typeof request>[0];

describe('Storage Reconciliation & Integrity Monitoring (Module 19 Phase 6.3 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let engine: ReconciliationEngineService;
  let storageService: DocumentStorageService;
  let storageConfig: StorageConfigService;

  let orgAId = '';
  let orgBId = '';
  let tokenA = '';
  let tokenB = '';

  const pdfBytes = Buffer.from(
    '%PDF-1.7\n1 0 obj\n<< /Reconcile 1 >>\nendobj\n%%EOF\n',
  );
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
    engine = app.get(ReconciliationEngineService);
    storageService = app.get(DocumentStorageService);
    storageConfig = app.get(StorageConfigService);

    const suffix = Date.now().toString(36);
    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p63-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P63A',
        organizationName: `Optica P63 A ${suffix}`,
        branchName: 'P63 A HQ',
      })
      .expect(201);
    const bodyA = regA.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenA = bodyA.data?.accessToken ?? bodyA.accessToken ?? '';
    orgAId =
      bodyA.data?.context?.organizationId ??
      bodyA.context?.organizationId ??
      '';

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p63-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P63B',
        organizationName: `Optica P63 B ${suffix}`,
        branchName: 'P63 B HQ',
      })
      .expect(201);
    const bodyB = regB.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenB = bodyB.data?.accessToken ?? bodyB.accessToken ?? '';
    orgBId =
      bodyB.data?.context?.organizationId ??
      bodyB.context?.organizationId ??
      '';
  });

  afterAll(async () => {
    await app.close();
  });

  it('detects orphaned (respecting grace period & active ops), missing, checksum mismatch, metadata mismatch, duplicate refs, and quota drift without mutating data', async () => {
    const oldMtime = new Date(Date.now() - 48 * 3600_000);
    const rootDir = storageConfig.getLocalStorageRoot();

    // 1. True orphan older than 24h grace period
    const orphanKey = `${orgAId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: orphanKey,
      body: pdfBytes,
      contentType: 'application/pdf',
    });
    const orphanPath = path.join(rootDir, orphanKey);
    await fs.utimes(orphanPath, oldMtime, oldMtime);

    // 2. Recent unreferenced object within grace period (must NOT be flagged as orphan)
    const freshKey = `${orgAId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: freshKey,
      body: pdfBytes,
      contentType: 'application/pdf',
    });

    // 3. Active upload session object (must NOT be flagged as orphan)
    const activeSessKey = `${orgAId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: activeSessKey,
      body: pdfBytes,
      contentType: 'application/pdf',
    });
    await fs.utimes(path.join(rootDir, activeSessKey), oldMtime, oldMtime);
    await prisma.documentUploadSession.create({
      data: {
        organizationId: orgAId,
        storageProvider: 'local',
        storageKey: activeSessKey,
        expectedMimeType: 'application/pdf',
        reservedBytes: BigInt(pdfBytes.length),
        status: 'RESERVED',
        expiresAt: new Date(Date.now() + 3600_000),
      },
    });

    // 4. Document + Version with missing physical object
    const missingKey = `${orgAId}/2026/12/${randomUUID()}.pdf`;
    const missingDoc = await prisma.document.create({
      data: {
        organizationId: orgAId,
        documentNumber: `DOC-MISS-${Date.now()}`,
        title: 'Missing Physical Doc',
        categoryCode: 'GENERAL',
        documentType: 'PDF',
        mimeType: 'application/pdf',
        originalFileName: 'missing.pdf',
        storedFileName: path.basename(missingKey),
        storageProvider: 'local',
        storageKey: missingKey,
        fileSizeBytes: BigInt(pdfBytes.length),
        checksumSha256: pdfSha256,
        status: 'AVAILABLE',
        scanStatus: 'CLEAN',
        versions: {
          create: {
            versionNumber: 1,
            storageProvider: 'local',
            storageKey: missingKey,
            originalFileName: 'missing.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: BigInt(pdfBytes.length),
            checksumSha256: pdfSha256,
          },
        },
      },
    });

    // 5. Document + Version with checksum mismatch & size mismatch
    const badHashKey = `${orgAId}/2026/12/${randomUUID()}.pdf`;
    await storageService.putObject({
      key: badHashKey,
      body: pdfBytes,
      contentType: 'application/pdf',
    });
    await prisma.document.create({
      data: {
        organizationId: orgAId,
        documentNumber: `DOC-HASH-${Date.now()}`,
        title: 'Corrupted Doc',
        categoryCode: 'GENERAL',
        documentType: 'PDF',
        mimeType: 'application/pdf',
        originalFileName: 'corrupt.pdf',
        storedFileName: path.basename(badHashKey),
        storageProvider: 'local',
        storageKey: badHashKey,
        fileSizeBytes: BigInt(99999),
        checksumSha256: '0'.repeat(64),
        status: 'AVAILABLE',
        scanStatus: 'CLEAN',
        versions: {
          create: {
            versionNumber: 1,
            storageProvider: 'local',
            storageKey: badHashKey,
            originalFileName: 'corrupt.pdf',
            mimeType: 'application/pdf',
            fileSizeBytes: BigInt(99999),
            checksumSha256: '0'.repeat(64),
          },
        },
      },
    });

    // 6. Duplicate Document reference
    await prisma.document.create({
      data: {
        organizationId: orgAId,
        documentNumber: `DOC-DUP-${Date.now()}`,
        title: 'Duplicate Key Doc',
        categoryCode: 'GENERAL',
        documentType: 'PDF',
        mimeType: 'application/pdf',
        originalFileName: 'dup.pdf',
        storedFileName: path.basename(badHashKey),
        storageProvider: 'local',
        storageKey: badHashKey,
        fileSizeBytes: BigInt(pdfBytes.length),
        checksumSha256: pdfSha256,
        status: 'AVAILABLE',
        scanStatus: 'CLEAN',
      },
    });

    // Intentionally stale DocumentStorageUsage to test drift detection without mutation
    await prisma.documentStorageUsage.upsert({
      where: { organizationId: orgAId },
      create: {
        organizationId: orgAId,
        usedBytes: BigInt(1),
        reservedBytes: BigInt(0),
        archivedBytes: BigInt(0),
        fileCount: 0,
      },
      update: { usedBytes: BigInt(1) },
    });

    const report = await engine.runOrganizationReconciliation({
      organizationId: orgAId,
      orphanGraceHours: 24,
      fullChecksumVerification: true,
      batchSize: 50,
    });

    expect(report.dryRun).toBe(true);
    expect(report.status).toBe('COMPLETED');
    expect(report.orphanedObjectCount).toBe(1);
    expect(report.missingObjectCount).toBe(1);
    expect(report.checksumMismatchCount).toBe(1);
    expect(report.metadataMismatchCount).toBeGreaterThanOrEqual(1);
    expect(report.duplicateReferenceCount).toBeGreaterThanOrEqual(1);

    // Non-destructive guarantees: orphan file still exists, missing DB record still exists, usage untouched
    expect(await storageService.objectExists(orphanKey)).toBe(true);
    expect(
      await prisma.document.findUnique({ where: { id: missingDoc.id } }),
    ).not.toBeNull();
    const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgAId },
    });
    expect(usageAfter.usedBytes).toBe(BigInt(1));

    const summary = report.summary as {
      quotaSummary?: { hasDrift: boolean; drift: { usedBytes: number } };
    };
    expect(summary.quotaSummary?.hasDrift).toBe(true);

    // Tenant APIs & cross-tenant isolation
    const listRes = await request(httpServer)
      .get('/api/v1/documents/reconciliation')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect((listRes.body as { total: number }).total).toBeGreaterThanOrEqual(1);

    const issuesRes = await request(httpServer)
      .get(
        `/api/v1/documents/reconciliation/${report.id}/issues?page=1&limit=10`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const issuesBody = issuesRes.body as {
      items: Array<{ category: string; objectKeyHash: string }>;
    };
    expect(issuesBody.items.length).toBeGreaterThanOrEqual(4);
    expect(JSON.stringify(issuesBody)).not.toContain(orphanKey);

    // Org B cannot read Org A's report (404)
    await request(httpServer)
      .get(`/api/v1/documents/reconciliation/${report.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
  });

  it('marks report PARTIAL on storage listing failure and never classifies incomplete scan as orphans', async () => {
    const spy = jest
      .spyOn(storageService, 'listObjectsPage')
      .mockRejectedValueOnce(new Error('Simulated S3 listing failure'));

    const report = await engine.runOrganizationReconciliation({
      organizationId: orgBId,
      orphanGraceHours: 24,
    });
    spy.mockRestore();

    expect(['PARTIAL', 'FAILED']).toContain(report.status);
    expect(report.orphanedObjectCount).toBe(0);
    expect(report.errorCount).toBeGreaterThanOrEqual(1);
  });

  it('calculates outstanding terminal reservations, soft-deleted/archived/multi-version usedBytes, archivedBytes subset, and logical fileCount without mutating quota', async () => {
    const suffix = `${Date.now().toString(36)}-q`;
    const regQ = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p631-q-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Quota',
        lastName: 'Tester',
        organizationName: `Optica P631 Q ${suffix}`,
        branchName: 'Q HQ',
      })
      .expect(201);
    const bodyQ = regQ.body as {
      data?: { context?: { organizationId: string } };
      context?: { organizationId: string };
    };
    const orgQId =
      bodyQ.data?.context?.organizationId ??
      bodyQ.context?.organizationId ??
      '';

    const future = new Date(Date.now() + 3600_000);

    // Outstanding terminal reservations: EXPIRED (1024) + FAILED (512) + CANCELLED (256) = 1792
    await prisma.documentUploadSession.createMany({
      data: [
        {
          organizationId: orgQId,
          storageProvider: 'local',
          storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(1024),
          status: 'EXPIRED',
          quotaCommitted: false,
          quotaReleased: false,
          expiresAt: future,
        },
        {
          organizationId: orgQId,
          storageProvider: 'local',
          storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(512),
          status: 'FAILED',
          quotaCommitted: false,
          quotaReleased: false,
          expiresAt: future,
        },
        {
          organizationId: orgQId,
          storageProvider: 'local',
          storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(256),
          status: 'CANCELLED',
          quotaCommitted: false,
          quotaReleased: false,
          expiresAt: future,
        },
        // Excluded: released, committed, and zero-byte
        {
          organizationId: orgQId,
          storageProvider: 'local',
          storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(999),
          status: 'EXPIRED',
          quotaCommitted: false,
          quotaReleased: true,
          expiresAt: future,
        },
        {
          organizationId: orgQId,
          storageProvider: 'local',
          storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(888),
          status: 'COMPLETED',
          quotaCommitted: true,
          quotaReleased: false,
          expiresAt: future,
        },
        {
          organizationId: orgQId,
          storageProvider: 'local',
          storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
          expectedMimeType: 'application/pdf',
          reservedBytes: BigInt(0),
          status: 'RESERVED',
          quotaCommitted: false,
          quotaReleased: false,
          expiresAt: future,
        },
      ],
    });

    const mkDoc = async (
      status:
        'AVAILABLE' | 'ARCHIVED' | 'DELETED' | 'DELETION_PENDING' | 'FAILED',
      sizes: number[],
    ) => {
      const k = `${orgQId}/2026/12/${randomUUID()}.pdf`;
      return prisma.document.create({
        data: {
          organizationId: orgQId,
          documentNumber: `Q-${randomUUID().slice(0, 8)}`,
          title: `Doc ${status}`,
          categoryCode: 'GENERAL',
          documentType: 'PDF',
          mimeType: 'application/pdf',
          originalFileName: 'q.pdf',
          storedFileName: path.basename(k),
          storageProvider: 'local',
          storageKey: k,
          fileSizeBytes: BigInt(sizes[sizes.length - 1] ?? 1),
          checksumSha256: pdfSha256,
          status,
          scanStatus: 'CLEAN',
          ...(sizes.length > 0
            ? {
                versions: {
                  create: sizes.map((sz, idx) => ({
                    versionNumber: idx + 1,
                    storageProvider: 'local',
                    storageKey: `${orgQId}/2026/12/${randomUUID()}.pdf`,
                    originalFileName: 'q.pdf',
                    mimeType: 'application/pdf',
                    fileSizeBytes: BigInt(sz),
                    checksumSha256: pdfSha256,
                  })),
                },
              }
            : {}),
        },
      });
    };

    // Multi-version active (300 + 400 = 700), Archived (500), Soft-deleted with retained version (200),
    // Deletion-pending (150), Failed with retained version (100), Purged DELETED (0), Failed without version (0)
    await mkDoc('AVAILABLE', [300, 400]);
    await mkDoc('ARCHIVED', [500]);
    await mkDoc('DELETED', [200]);
    await mkDoc('DELETION_PENDING', [150]);
    await mkDoc('FAILED', [100]);
    await mkDoc('DELETED', []);
    await mkDoc('FAILED', []);

    await prisma.documentStorageUsage.upsert({
      where: { organizationId: orgQId },
      create: {
        organizationId: orgQId,
        usedBytes: BigInt(1650),
        reservedBytes: BigInt(1792),
        archivedBytes: BigInt(500),
        fileCount: 5,
      },
      update: {
        usedBytes: BigInt(1650),
        reservedBytes: BigInt(1792),
        archivedBytes: BigInt(500),
        fileCount: 5,
      },
    });

    const report = await engine.runOrganizationReconciliation({
      organizationId: orgQId,
    });
    const summary = report.summary as {
      quotaSummary: {
        hasDrift: boolean;
        expected: {
          usedBytes: number;
          reservedBytes: number;
          archivedBytes: number;
          fileCount: number;
        };
        drift: {
          usedBytes: number;
          reservedBytes: number;
          archivedBytes: number;
          fileCount: number;
        };
      };
    };

    expect(summary.quotaSummary.expected).toEqual({
      usedBytes: 1650,
      reservedBytes: 1792,
      archivedBytes: 500,
      fileCount: 5,
    });
    expect(summary.quotaSummary.expected.archivedBytes).toBeLessThanOrEqual(
      summary.quotaSummary.expected.usedBytes,
    );
    expect(summary.quotaSummary.hasDrift).toBe(false);

    // Reconciliation must never mutate DocumentStorageUsage
    const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgQId },
    });
    expect(Number(usageAfter.reservedBytes)).toBe(1792);
    expect(Number(usageAfter.usedBytes)).toBe(1650);
  });

  it('enforces granular organization and platform reconciliation RBAC boundaries', async () => {
    const suffix = `${Date.now().toString(36)}-rbac`;
    const branchA = await prisma.branch.findFirstOrThrow({
      where: { organizationId: orgAId },
    });

    // Staff with DOCUMENTS_RECONCILIATION_VIEW ONLY (cannot initiate or cancel)
    const viewOnlyRole = await prisma.role.create({
      data: {
        organizationId: orgAId,
        code: `RECON_VIEW_${suffix}`,
        name: 'Recon View Only',
        scope: 'ORGANIZATION',
      },
    });
    await prisma.rolePermission.create({
      data: {
        roleId: viewOnlyRole.id,
        permissionKey: OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_VIEW,
      },
    });
    const staffEmail = `recon-view-${suffix}@optica.in`;
    const inv = await request(httpServer)
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-organization-id', orgAId)
      .send({
        email: staffEmail,
        roleId: viewOnlyRole.id,
        branchIds: [branchA.id],
      })
      .expect(201);
    const invToken =
      (inv.body as { data?: { token: string }; token?: string }).data?.token ??
      (inv.body as { token: string }).token;
    const acc = await request(httpServer)
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invToken,
        firstName: 'Recon',
        lastName: 'Viewer',
        password: 'StaffPass#2026Secure',
      })
      .expect(200);
    const staffToken =
      (acc.body as { data?: { accessToken: string }; accessToken?: string })
        .data?.accessToken ?? (acc.body as { accessToken: string }).accessToken;

    // View-only staff can list reports (200), but cannot trigger (403) or cancel (403)
    const listRes = await request(httpServer)
      .get('/api/v1/documents/reconciliation')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    const firstReportId = (listRes.body as { items: Array<{ id: string }> })
      .items[0]?.id;

    await request(httpServer)
      .post('/api/v1/documents/reconciliation')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({})
      .expect(403);

    if (firstReportId) {
      await request(httpServer)
        .post(`/api/v1/documents/reconciliation/${firstReportId}/cancel`)
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(403);

      // Org B cannot read issues or cancel Org A's report (404)
      await request(httpServer)
        .get(`/api/v1/documents/reconciliation/${firstReportId}/issues`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
      await request(httpServer)
        .post(`/api/v1/documents/reconciliation/${firstReportId}/cancel`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
    }

    // Platform RBAC: PLATFORM_VIEWER can view aggregate overview (without organizationId),
    // but gets 403 on detailed :id and :id/issues; SUPER_ADMIN gets 200.
    const jwtService = app.get(JwtService);
    const configService = app.get(ConfigService);
    const jwtSecret =
      configService.get<string>('auth.jwtAccessSecret') ??
      'optica-dev-access-secret-not-for-production';
    const bootstrapSecret =
      process.env.PLATFORM_BOOTSTRAP_SECRET || 'optica-e2e-bootstrap-secret';

    let superAdmin = await prisma.platformAdministrator.findFirst({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    });
    let superToken = '';
    if (superAdmin) {
      const s = await prisma.platformSession.create({
        data: {
          adminId: superAdmin.id,
          refreshToken: `p631-sa-${suffix}`,
          expiresAt: new Date(Date.now() + 3600_000),
        },
      });
      superToken = jwtService.sign(
        {
          sub: superAdmin.id,
          email: superAdmin.email,
          sessionId: s.id,
          role: superAdmin.role,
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
          email: `p631-sa-${suffix}@optica.in`,
          fullName: 'P631 SA',
          password: 'PlatformPass#2026Secure',
        })
        .expect(201);
      superToken = (boot.body as { accessToken: string }).accessToken;
      superAdmin = await prisma.platformAdministrator.findFirstOrThrow({
        where: { role: 'SUPER_ADMIN' },
      });
    }

    const pInv = await request(httpServer)
      .post('/api/v1/platform/administrators/invite')
      .set('Authorization', `Bearer ${superToken}`)
      .send({
        email: `p631-viewer-${suffix}@optica.in`,
        fullName: 'P631 Viewer',
        role: 'PLATFORM_VIEWER',
      })
      .expect(201);
    const pAcc = await request(httpServer)
      .post('/api/v1/platform/auth/accept-invite')
      .send({
        token: (pInv.body as { inviteToken: string }).inviteToken,
        password: 'ViewerPass#2026Secure',
      })
      .expect(201);
    const viewerToken = (pAcc.body as { accessToken: string }).accessToken;

    const ovRes = await request(httpServer)
      .get('/api/v1/platform/documents/reconciliation/overview')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);
    const ovItems = (ovRes.body as { items: Array<Record<string, unknown>> })
      .items;
    if (ovItems.length > 0) {
      expect(ovItems[0].organizationId).toBeUndefined();
    }

    if (firstReportId) {
      await request(httpServer)
        .get(`/api/v1/platform/documents/reconciliation/${firstReportId}`)
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(403);
      await request(httpServer)
        .get(
          `/api/v1/platform/documents/reconciliation/${firstReportId}/issues`,
        )
        .set('Authorization', `Bearer ${viewerToken}`)
        .expect(403);

      await request(httpServer)
        .get(`/api/v1/platform/documents/reconciliation/${firstReportId}`)
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
      await request(httpServer)
        .get(
          `/api/v1/platform/documents/reconciliation/${firstReportId}/issues`,
        )
        .set('Authorization', `Bearer ${superToken}`)
        .expect(200);
    }
  });
});
