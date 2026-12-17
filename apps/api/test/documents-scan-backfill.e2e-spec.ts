import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { MalwareScanService } from '../src/modules/documents/scanning/malware-scan.service';
import { ScanBackfillService } from '../src/modules/documents/scanning/scan-backfill.service';
import { StorageConfigService } from '../src/modules/documents/storage/storage-config.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.5.1.2 — Historical Document Malware Scan Backfill (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let configService: ConfigService;
  let storageConfig: StorageConfigService;
  let storageService: DocumentStorageService;
  let malwareScanService: MalwareScanService;
  let backfillService: ScanBackfillService;

  let orgId = '';
  let branchId = '';
  let ownerId = '';
  let ownerToken = '';
  let superAdminToken = '';
  let viewerToken = '';

  const pdfBytes = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Backfill 1 >>\nendobj\n%%EOF',
  );
  const pdfSha = createHash('sha256').update(pdfBytes).digest('hex');

  async function createHistoricalDoc(opts: {
    title: string;
    status?: 'SCAN_NOT_CONFIGURED' | 'DELETED' | 'DELETION_PENDING';
    versionScanStatus?: 'SCAN_NOT_CONFIGURED' | 'FAILED';
    missingFile?: boolean;
  }) {
    const key = `${orgId}/2026/12/v1-${randomUUID()}.pdf`;
    if (!opts.missingFile) {
      await storageService.putObject({
        key,
        body: pdfBytes,
        contentType: 'application/pdf',
        contentLength: pdfBytes.length,
      });
    }

    const doc = await prisma.document.create({
      data: {
        organizationId: orgId,
        branchId,
        documentNumber: `BF-${randomUUID().slice(0, 8)}`,
        title: opts.title,
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        mimeType: 'application/pdf',
        originalFileName: 'hist.pdf',
        storedFileName: 'hist.pdf',
        storageProvider: 'local',
        storageKey: key,
        fileSizeBytes: BigInt(pdfBytes.length),
        checksumSha256: pdfSha,
        scanStatus: opts.versionScanStatus ?? 'SCAN_NOT_CONFIGURED',
        status: opts.status ?? 'SCAN_NOT_CONFIGURED',
        integrityStatus: 'VERIFIED',
        currentVersionNumber: 1,
        uploadedById: ownerId,
      },
    });

    const version = await prisma.documentVersion.create({
      data: {
        documentId: doc.id,
        versionNumber: 1,
        storageProvider: 'local',
        storageKey: key,
        originalFileName: 'hist.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: BigInt(pdfBytes.length),
        checksumSha256: pdfSha,
        scanStatus: opts.versionScanStatus ?? 'SCAN_NOT_CONFIGURED',
        uploadedById: ownerId,
      },
    });

    return { doc, version };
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
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    httpServer = app.getHttpServer() as HttpServer;
    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    configService = app.get(ConfigService);
    storageConfig = app.get(StorageConfigService);
    storageService = app.get(DocumentStorageService);
    malwareScanService = app.get(MalwareScanService);
    backfillService = app.get(ScanBackfillService);

    const suffix = `${Date.now().toString(36)}-bf`;
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `bf-owner-${suffix}@optica.test`,
        password: 'Password123!',
        firstName: 'Backfill',
        lastName: 'Owner',
        organizationName: `Backfill Clinic ${suffix}`,
        branchName: 'Main Branch',
      })
      .expect(201);

    const regBody = reg.body as {
      data?: {
        accessToken?: string;
        user?: { id: string };
        context?: { organizationId: string; activeBranchId?: string };
      };
      accessToken?: string;
      user?: { id: string };
      context?: { organizationId: string; activeBranchId?: string };
    };
    ownerToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';
    branchId =
      regBody.data?.context?.activeBranchId ??
      regBody.context?.activeBranchId ??
      '';
    ownerId = regBody.data?.user?.id ?? regBody.user?.id ?? '';

    const jwtSecret =
      configService.get<string>('auth.jwtAccessSecret') ??
      'optica-dev-access-secret-not-for-production';

    const existingSuper = await prisma.platformAdministrator.findFirst({
      where: { role: 'SUPER_ADMIN', status: 'ACTIVE' },
    });
    if (existingSuper) {
      const s = await prisma.platformSession.create({
        data: {
          adminId: existingSuper.id,
          refreshToken: `bf-sa-${suffix}`,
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
    }

    const viewerInv = await request(httpServer)
      .post('/api/v1/platform/administrators/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: `bf-viewer-${suffix}@optica.in`,
        fullName: 'BF Viewer',
        role: 'PLATFORM_VIEWER',
      })
      .expect(201);
    const acc = await request(httpServer)
      .post('/api/v1/platform/auth/accept-invite')
      .send({
        token: (viewerInv.body as { inviteToken: string }).inviteToken,
        password: 'PlatformPass#2026Secure',
      })
      .expect(201);
    viewerToken = (acc.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces platform authorization, cursor pagination, duplicate safety, deleted/deletion-pending exclusion, retry, and audit', async () => {
    // Seed 3 historical active docs + 1 DELETED + 1 DELETION_PENDING
    const h1 = await createHistoricalDoc({ title: 'Hist 1' });
    const h2 = await createHistoricalDoc({ title: 'Hist 2' });
    const h3 = await createHistoricalDoc({ title: 'Hist 3' });
    const delDoc = await createHistoricalDoc({
      title: 'Deleted Hist',
      status: 'DELETED',
    });
    const pendDelDoc = await createHistoricalDoc({
      title: 'Deletion Pending Hist',
      status: 'DELETION_PENDING',
    });

    // 10. Unauthorized tenant user denied (401/403)
    await request(httpServer)
      .post('/api/v1/platform/documents/scan-backfill/preview')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ organizationId: orgId })
      .expect((res) => {
        expect([401, 403]).toContain(res.status);
      });

    await request(httpServer)
      .post('/api/v1/platform/documents/scan-backfill/execute')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        organizationId: orgId,
        confirmBackfill: true,
        reason: 'Tenant attempt',
      })
      .expect((res) => {
        expect([401, 403]).toContain(res.status);
      });

    // 11. PLATFORM_VIEWER can preview and view status, but is denied execute (403)
    const previewRes = await request(httpServer)
      .post('/api/v1/platform/documents/scan-backfill/preview')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ organizationId: orgId, batchSize: 2 })
      .expect(201);
    expect((previewRes.body as { eligibleCount: number }).eligibleCount).toBe(
      3,
    );
    expect((previewRes.body as { hasMore: boolean }).hasMore).toBe(true);

    await request(httpServer)
      .get(`/api/v1/platform/documents/scan-backfill/status/${orgId}`)
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);

    await request(httpServer)
      .post('/api/v1/platform/documents/scan-backfill/execute')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        organizationId: orgId,
        confirmBackfill: true,
        reason: 'Viewer attempt',
      })
      .expect(403);

    // Enable clamav mode + mock enqueue for deterministic unit/E2E batching
    const scannerSpy = jest
      .spyOn(storageConfig, 'getScannerProvider')
      .mockReturnValue('clamav');
    const enqueuedJobIds: string[] = [];
    const enqueueSpy = jest
      .spyOn(malwareScanService, 'enqueueVersionScan')
      .mockImplementation((payload) => {
        enqueuedJobIds.push(
          malwareScanService.buildDeterministicJobId(payload),
        );
        return Promise.resolve(true);
      });

    try {
      // 1 & 2. Multiple cursor pages (batchSize=2 -> page 1 enqueues 2, hasMore=true)
      const page1 = await request(httpServer)
        .post('/api/v1/platform/documents/scan-backfill/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: orgId,
          confirmBackfill: true,
          reason: 'Historical scan page 1',
          batchSize: 2,
          maxBatches: 1,
        })
        .expect(201);
      const p1Body = page1.body as {
        enqueuedCount: number;
        nextCursor: string | null;
        hasMore: boolean;
      };
      expect(p1Body.enqueuedCount).toBe(2);
      expect(p1Body.hasMore).toBe(true);
      expect(p1Body.nextCursor).toBeTruthy();

      // 4. Restart/resume: new backfill call (even without cursor) picks up remaining 1 without duplicating page 1
      const page2 = await request(httpServer)
        .post('/api/v1/platform/documents/scan-backfill/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: orgId,
          confirmBackfill: true,
          reason: 'Historical scan resume page 2',
          batchSize: 2,
          maxBatches: 1,
        })
        .expect(201);
      expect((page2.body as { enqueuedCount: number }).enqueuedCount).toBe(1);
      expect((page2.body as { hasMore: boolean }).hasMore).toBe(false);

      // 3. Duplicate backfill request enqueues 0 additional jobs
      const dupRun = await request(httpServer)
        .post('/api/v1/platform/documents/scan-backfill/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: orgId,
          confirmBackfill: true,
          reason: 'Duplicate backfill check',
          batchSize: 10,
        })
        .expect(201);
      expect((dupRun.body as { enqueuedCount: number }).enqueuedCount).toBe(0);
      expect(enqueuedJobIds).toHaveLength(3);

      // 5 & 6. DELETED and DELETION_PENDING remain untouched (SCAN_NOT_CONFIGURED)
      const delVer = await prisma.documentVersion.findUnique({
        where: { id: delDoc.version.id },
      });
      const pendDelVer = await prisma.documentVersion.findUnique({
        where: { id: pendDelDoc.version.id },
      });
      expect(delVer?.scanStatus).toBe('SCAN_NOT_CONFIGURED');
      expect(pendDelVer?.scanStatus).toBe('SCAN_NOT_CONFIGURED');

      // 7 & 8. Missing storage object + failed scan retry visibility
      const missingDoc = await createHistoricalDoc({
        title: 'Missing Obj Hist',
        missingFile: true,
      });
      await request(httpServer)
        .post('/api/v1/platform/documents/scan-backfill/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: orgId,
          confirmBackfill: true,
          reason: 'Backfill missing obj',
          batchSize: 10,
        })
        .expect(201);

      await expect(
        malwareScanService.scanDocumentVersion({
          organizationId: orgId,
          documentId: missingDoc.doc.id,
          versionId: missingDoc.version.id,
          versionNumber: 1,
          expectedChecksumSha256: pdfSha,
        }),
      ).rejects.toThrow();

      // Simulate scanner failure recording FAILED on version
      await prisma.documentVersion.update({
        where: { id: missingDoc.version.id },
        data: {
          scanStatus: 'FAILED',
          scanAttemptCount: 1,
          lastScanError: 'Storage object not found',
        },
      });

      const statusRes = await request(httpServer)
        .get(`/api/v1/platform/documents/scan-backfill/status/${orgId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      const statusBody = statusRes.body as {
        counts: { pending: number; failed: number; clean: number };
        recentFailures: Array<{ versionId: string; lastScanError: string }>;
      };
      expect(statusBody.counts.pending).toBe(3);
      expect(statusBody.counts.failed).toBe(1);
      expect(
        statusBody.recentFailures.some(
          (f) => f.versionId === missingDoc.version.id,
        ),
      ).toBe(true);

      // Retrying failed versions with includeFailed=true re-enqueues missingDoc
      const retryRun = await request(httpServer)
        .post('/api/v1/platform/documents/scan-backfill/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: orgId,
          confirmBackfill: true,
          reason: 'Retry failed historical versions',
          includeFailed: true,
        })
        .expect(201);
      expect((retryRun.body as { enqueuedCount: number }).enqueuedCount).toBe(
        1,
      );

      // 9. New version uploaded during backfill: stale v1 scan does not approve v2
      await prisma.documentVersion.create({
        data: {
          documentId: h1.doc.id,
          versionNumber: 2,
          storageProvider: 'local',
          storageKey: h1.version.storageKey,
          originalFileName: 'v2.pdf',
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(pdfBytes.length),
          checksumSha256: pdfSha,
          scanStatus: 'PENDING',
        },
      });
      await prisma.document.update({
        where: { id: h1.doc.id },
        data: {
          currentVersionNumber: 2,
          status: 'PENDING_SCAN',
          scanStatus: 'PENDING',
        },
      });

      // Stale v1 scan completes CLEAN -> v1 becomes CLEAN, but Document stays PENDING_SCAN for v2
      const clamSpy = jest
        .spyOn(
          (
            malwareScanService as unknown as {
              clamavAdapter: { scanStreamDetailed: () => Promise<unknown> };
            }
          ).clamavAdapter,
          'scanStreamDetailed',
        )
        .mockResolvedValueOnce({
          verdict: 'CLEAN',
          engineVersion: 'ClamAV 1.3.1',
          message: 'ClamAV scan clean',
          scannedAt: new Date(),
        });
      await malwareScanService.scanDocumentVersion({
        organizationId: orgId,
        documentId: h1.doc.id,
        versionId: h1.version.id,
        versionNumber: 1,
        expectedChecksumSha256: pdfSha,
      });
      clamSpy.mockRestore();

      const h1After = await prisma.document.findUnique({
        where: { id: h1.doc.id },
      });
      expect(h1After?.status).toBe('PENDING_SCAN');
      expect(h1After?.currentVersionNumber).toBe(2);

      // 12. Audit records recorded in PlatformAuditLog
      const audits = await prisma.platformAuditLog.findMany({
        where: {
          organizationId: orgId,
          action: {
            in: [
              'DOCUMENT_SCAN_BACKFILL_PREVIEW',
              'DOCUMENT_SCAN_BACKFILL_EXECUTED',
            ],
          },
        },
      });
      expect(audits.length).toBeGreaterThanOrEqual(4);
      expect(h2.doc.id).toBeTruthy();
      expect(h3.doc.id).toBeTruthy();
      expect(backfillService).toBeDefined();
    } finally {
      scannerSpy.mockRestore();
      enqueueSpy.mockRestore();
    }
  }, 20000);

  it('handles Redis unavailability mid-batch, resume, and concurrent platform admin backfills safely', async () => {
    const org2 = await prisma.organization.create({
      data: {
        name: `Backfill Rel Org ${Date.now().toString(36)}`,
        slug: `bf-rel-${Date.now().toString(36)}`,
      },
    });
    const branch2 = await prisma.branch.create({
      data: {
        organizationId: org2.id,
        name: 'Rel Branch',
        code: `BR-${Date.now().toString(36)}`,
      },
    });
    const relOrgId = org2.id;
    const relBranchId = branch2.id;

    const createHist = async (label: string) => {
      const key = `${relOrgId}/2026/12/rel-${label}-${randomUUID()}.pdf`;
      await storageService.putObject({
        key,
        body: pdfBytes,
        contentType: 'application/pdf',
        contentLength: pdfBytes.length,
      });
      const doc = await prisma.document.create({
        data: {
          organizationId: relOrgId,
          branchId: relBranchId,
          documentNumber: `HIST-REL-${label}-${Date.now().toString(36)}`,
          title: `Reliability ${label}`,
          categoryCode: 'GENERAL_DOCUMENT',
          documentType: 'OTHER',
          mimeType: 'application/pdf',
          originalFileName: `${label}.pdf`,
          storedFileName: `${label}.pdf`,
          storageProvider: 'local',
          storageKey: key,
          fileSizeBytes: BigInt(pdfBytes.length),
          checksumSha256: pdfSha,
          scanStatus: 'SCAN_NOT_CONFIGURED',
          status: 'SCAN_NOT_CONFIGURED',
          integrityStatus: 'VERIFIED',
          currentVersionNumber: 1,
        },
      });
      const version = await prisma.documentVersion.create({
        data: {
          documentId: doc.id,
          versionNumber: 1,
          storageProvider: 'local',
          storageKey: key,
          originalFileName: `${label}.pdf`,
          mimeType: 'application/pdf',
          fileSizeBytes: BigInt(pdfBytes.length),
          checksumSha256: pdfSha,
          scanStatus: 'SCAN_NOT_CONFIGURED',
        },
      });
      return { doc, version };
    };

    const r1 = await createHist('r1');
    const r2 = await createHist('r2');
    const r3 = await createHist('r3');
    const r4 = await createHist('r4');

    const scannerSpy = jest
      .spyOn(storageConfig, 'getScannerProvider')
      .mockReturnValue('clamav');

    // Simulate Redis becoming unavailable on the 2nd item of a batch
    let callCount = 0;
    let redisDown = false;
    const targetVersionIds = new Set([
      r1.version.id,
      r2.version.id,
      r3.version.id,
      r4.version.id,
    ]);
    const enqueuedIds: string[] = [];
    const jobStateSpy = jest
      .spyOn(malwareScanService, 'getScanJobState')
      .mockImplementation((payload) => {
        if (!targetVersionIds.has(payload.versionId)) {
          return Promise.resolve('waiting');
        }
        if (redisDown) {
          return Promise.resolve('QUEUE_UNAVAILABLE');
        }
        if (enqueuedIds.includes(payload.versionId)) {
          return Promise.resolve('waiting');
        }
        return Promise.resolve('NOT_FOUND');
      });
    const enqueueSpy = jest
      .spyOn(malwareScanService, 'enqueueVersionScan')
      .mockImplementation((payload) => {
        callCount += 1;
        if (callCount === 2) {
          redisDown = true;
          return Promise.resolve(false);
        }
        enqueuedIds.push(payload.versionId);
        return Promise.resolve(true);
      });

    try {
      const midFailRes = await request(httpServer)
        .post('/api/v1/platform/documents/scan-backfill/execute')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          organizationId: relOrgId,
          confirmBackfill: true,
          reason: 'Simulate Redis down mid-batch',
          batchSize: 4,
          maxBatches: 1,
        })
        .expect(201);

      const midBody = midFailRes.body as {
        enqueuedCount: number;
        enqueueFailedCount: number;
        hasMore: boolean;
      };
      expect(midBody.enqueuedCount).toBe(1);
      expect(midBody.enqueueFailedCount).toBe(1);
      expect(midBody.hasMore).toBe(true);

      // The failed item must be FAILED (never AVAILABLE), and remaining items stopped cleanly
      const versionsAfterMidFail = await prisma.documentVersion.findMany({
        where: {
          id: {
            in: [r1.version.id, r2.version.id, r3.version.id, r4.version.id],
          },
        },
      });
      const failedOnes = versionsAfterMidFail.filter(
        (v) => v.scanStatus === 'FAILED',
      );
      const pendingOnes = versionsAfterMidFail.filter(
        (v) => v.scanStatus === 'PENDING',
      );
      const untouchedOnes = versionsAfterMidFail.filter(
        (v) => v.scanStatus === 'SCAN_NOT_CONFIGURED',
      );
      expect(failedOnes).toHaveLength(1);
      expect(pendingOnes).toHaveLength(1);
      expect(untouchedOnes).toHaveLength(2);

      // Now Redis recovers: concurrent backfill requests with includeFailed=true
      // must enqueue the 1 failed + 2 untouched = 3 remaining versions exactly once total
      redisDown = false;
      enqueueSpy.mockImplementation((payload) => {
        enqueuedIds.push(payload.versionId);
        return Promise.resolve(true);
      });

      const [c1, c2] = await Promise.all([
        request(httpServer)
          .post('/api/v1/platform/documents/scan-backfill/execute')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({
            organizationId: relOrgId,
            confirmBackfill: true,
            includeFailed: true,
            reason: 'Concurrent admin 1 recovery',
            batchSize: 10,
          }),
        request(httpServer)
          .post('/api/v1/platform/documents/scan-backfill/execute')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({
            organizationId: relOrgId,
            confirmBackfill: true,
            includeFailed: true,
            reason: 'Concurrent admin 2 recovery',
            batchSize: 10,
          }),
      ]);
      expect(c1.status).toBe(201);
      expect(c2.status).toBe(201);

      const c1Enqueued = (c1.body as { enqueuedCount: number }).enqueuedCount;
      const c2Enqueued = (c2.body as { enqueuedCount: number }).enqueuedCount;
      expect(c1Enqueued + c2Enqueued).toBe(3);
      expect(new Set(enqueuedIds).size).toBe(4);
    } finally {
      scannerSpy.mockRestore();
      enqueueSpy.mockRestore();
      jobStateSpy.mockRestore();
    }
  }, 20000);
});
