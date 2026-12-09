import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { StorageReconciliationService } from '../src/modules/documents/upload/storage-reconciliation.service';
import { DocumentVersionService } from '../src/modules/documents/versioning/document-version.service';

type HttpServer = Parameters<typeof request>[0];

describe('Permanent Uncertainty Tracking & Late-Write Survival (Module 19 Phase 6.4.2.5 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let quotaService: StorageQuotaService;
  let reconciliationQuota: ReconciliationQuotaService;
  let versionService: DocumentVersionService;
  let storageService: DocumentStorageService;
  let reconciliationService: StorageReconciliationService;

  let orgId = '';
  let docId = '';
  let v1Key = '';

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase6425 1 >>\n%%EOF\n');
  const pdfSha1 = createHash('sha256').update(pdfBytes1).digest('hex');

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
    quotaService = app.get(StorageQuotaService);
    reconciliationQuota = app.get(ReconciliationQuotaService);
    versionService = app.get(DocumentVersionService);
    storageService = app.get(DocumentStorageService);
    reconciliationService = app.get(StorageReconciliationService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6425-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6425',
        organizationName: `Optica P6425 ${suffix}`,
        branchName: 'P6425 HQ',
      })
      .expect(201);
    const regBody = reg.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    const tenantToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';

    const sess = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Phase 6.4.2.5 Base Doc',
        originalFileName: 'base-6425.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes1.length,
        expectedSha256: pdfSha1,
      })
      .expect(201);
    const sId = (sess.body as { id: string }).id;
    const up = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sId}/upload`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes1)
      .expect(201);
    docId = (up.body as { documentId: string }).documentId;
    const v1 = await prisma.documentVersion.findFirstOrThrow({
      where: { documentId: docId },
    });
    v1Key = v1.storageKey;
  }, 60_000);

  afterAll(async () => {
    await app.close();
  });

  async function expectZeroDrift(targetOrgId: string) {
    const cmp =
      await reconciliationQuota.compareOrganizationQuotaBigInt(targetOrgId);
    expect(cmp.drift.usedBytes).toBe(BigInt(0));
    expect(cmp.drift.reservedBytes).toBe(BigInt(0));
    expect(cmp.drift.archivedBytes).toBe(BigInt(0));
    expect(cmp.drift.fileCount).toBe(0);
    expect(cmp.hasDrift).toBe(false);
    return cmp;
  }

  it('A/B/C/D/G/J — Uncertain NEW_VERSION and RESTORE_VERSION tombstones survive 30+ days, reconcile safely, and clean late objects without double-releasing quota', async () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    for (const opType of ['NEW_VERSION', 'RESTORE_VERSION'] as const) {
      const key = `${orgId}/v99-aged-${opType}-${randomUUID()}.pdf`;
      const res = await quotaService.createVersionReservation({
        organizationId: orgId,
        documentId: docId,
        operationType: opType,
        requestedBytesNum: 210,
        attemptStorageKey: key,
        storageProvider: storageService.getProviderName(),
        leaseOwnerToken: randomUUID(),
        ttlMs: -70_000,
      });

      // Backdate createdAt by 30 days (far beyond old 24h retention window) while ioCompletedAt remains null
      await prisma.documentStorageReservation.update({
        where: { id: res.id },
        data: { createdAt: thirtyDaysAgo },
      });

      // Pass 1: releases quota once, preserves UNCERTAIN_LATE_WRITE
      const pass1 = await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
      expect(pass1.released).toBe(1);
      await expectZeroDrift(orgId);

      // Pass 2 & Pass 3: even after 30 days, tombstone is NOT marked CLEANED while ioCompletedAt is null
      const pass2 = await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
      expect(pass2.recheckedPending).toBe(1);

      const agedRow = await prisma.documentStorageReservation.findUniqueOrThrow(
        {
          where: { id: res.id },
        },
      );
      expect(agedRow.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
      expect(agedRow.cleanupPending).toBe(true);
      expect(agedRow.quotaReleased).toBe(true);
      expect(agedRow.cleanupCompletedAt).toBeNull();

      // Late object appears after 30 days
      await storageService.putObject({
        key,
        body: Buffer.from(`%PDF-1.7\n%aged-late-${opType}`),
        contentType: 'application/pdf',
        overwrite: true,
      });

      // Reconciliation does not misclassify or delete tombstone-owned key as unrelated orphan
      const recon = await reconciliationService.reconcileOrganizationStorage({
        organizationId: orgId,
        dryRun: false,
        gracePeriodMs: 0,
      });
      expect(recon.deletedKeys).not.toContain(key);
      expect(await storageService.objectExists(key)).toBe(true);

      // Recovery discovers and deletes the late object without releasing quota again
      const pass3 = await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
      expect(pass3.lateCleaned).toBe(1);
      expect(pass3.released).toBe(0);
      expect(await storageService.objectExists(key)).toBe(false);

      const finalRow =
        await prisma.documentStorageReservation.findUniqueOrThrow({
          where: { id: res.id },
        });
      expect(finalRow.cleanupState).toBe('CLEANED');
      expect(finalRow.cleanupPending).toBe(false);
      expect(finalRow.lastCleanupResult).toBe('LATE_OBJECT_DELETED');
      await expectZeroDrift(orgId);
    }
  });

  it('F/H/I/K — Protects old committed versions, enforces concurrency fencing, preserves FAILED_RETRYABLE after 30 days, and finalizes on confirmed I/O completion', async () => {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    // F: Old tombstone referencing committed v1Key protects version
    const protRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 80,
      attemptStorageKey: v1Key,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await prisma.documentStorageReservation.update({
      where: { id: protRes.id },
      data: { createdAt: thirtyDaysAgo },
    });

    const protPass = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(protPass.skipped).toBeGreaterThanOrEqual(1);
    expect(await storageService.objectExists(v1Key)).toBe(true);
    const protRow = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: protRes.id },
    });
    expect(protRow.cleanupState).toBe('CLEANED');
    expect(protRow.lastCleanupResult).toBe('COMMITTED_VERSION_PROTECTED');
    await quotaService.releaseVersionReservation({
      organizationId: orgId,
      reservationId: protRes.id,
      markExpired: true,
    });

    // H & I: Failed physical deletion on 30-day-old tombstone remains FAILED_RETRYABLE; concurrent retry cleans once
    const failKey = `${orgId}/v98-aged-fail-${randomUUID()}.pdf`;
    const failRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 120,
      attemptStorageKey: failKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await prisma.documentStorageReservation.update({
      where: { id: failRes.id },
      data: { createdAt: thirtyDaysAgo },
    });
    await storageService.putObject({
      key: failKey,
      body: Buffer.from('%PDF-1.7\n%aged-fail'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const delSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockRejectedValueOnce(new Error('Simulated transient disk error'));
    const failRun = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(failRun.failed).toBe(1);
    delSpy.mockRestore();

    const failRow = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: failRes.id },
    });
    expect(failRow.cleanupState).toBe('FAILED_RETRYABLE');
    expect(failRow.cleanupPending).toBe(true);

    const [w1, w2] = await Promise.all([
      versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      ),
      versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      ),
    ]);
    expect(w1.released + w2.released).toBe(1);
    expect(await storageService.objectExists(failKey)).toBe(false);

    // K: Confirmed provider I/O completion (ioCompletedAt != null) with absent object safely finalizes CLEANED
    const confKey = `${orgId}/v97-confirmed-io-${randomUUID()}.pdf`;
    const confRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 95,
      attemptStorageKey: confKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await quotaService.markVersionIoCompleted({
      organizationId: orgId,
      reservationId: confRes.id,
      outcome: 'PROVIDER_CONFIRMED_FAILURE',
    });

    const confPass = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(confPass.released).toBe(1);
    const confRow = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: confRes.id },
    });
    expect(confRow.cleanupState).toBe('CLEANED');
    expect(confRow.cleanupPending).toBe(false);
    await expectZeroDrift(orgId);
  });
});
