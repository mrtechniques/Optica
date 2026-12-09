import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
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
});
