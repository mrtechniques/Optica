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

describe('Durable Late-Write Cleanup Tombstones & Post-Crash Discovery (Module 19 Phase 6.4.2.4 E2E)', () => {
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

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase6424 1 >>\n%%EOF\n');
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
        email: `p6424-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6424',
        organizationName: `Optica P6424 ${suffix}`,
        branchName: 'P6424 HQ',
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
        title: 'Phase 6.4.2.4 Base Doc',
        originalFileName: 'base-6424.pdf',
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

  it('Test A & B & F — Late NEW_VERSION and RESTORE_VERSION writes after quota release & worker crash are discovered via tombstone and cleaned without double-releasing quota', async () => {
    for (const opType of ['NEW_VERSION', 'RESTORE_VERSION'] as const) {
      const key = `${orgId}/v99-tombstone-${opType}-${randomUUID()}.pdf`;
      const res = await quotaService.createVersionReservation({
        organizationId: orgId,
        documentId: docId,
        operationType: opType,
        requestedBytesNum: 250,
        attemptStorageKey: key,
        storageProvider: storageService.getProviderName(),
        leaseOwnerToken: randomUUID(),
        ttlMs: -70_000, // past grace window; ioCompletedAt remains null (uncertain I/O)
      });

      // Pass 1: object absent, ioCompletedAt=null -> quota released once, tombstone preserved as UNCERTAIN_LATE_WRITE
      const pass1 = await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
      expect(pass1.released).toBe(1);
      await expectZeroDrift(orgId);

      const afterPass1 =
        await prisma.documentStorageReservation.findUniqueOrThrow({
          where: { id: res.id },
        });
      expect(afterPass1.quotaReleased).toBe(true);
      expect(afterPass1.cleanupPending).toBe(true);
      expect(afterPass1.cleanupState).toBe('UNCERTAIN_LATE_WRITE');

      // Pass 2 while still absent (before retention elapses) -> rechecked, still pending
      const pass2 = await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
      expect(pass2.recheckedPending).toBe(1);

      // Delayed write finishes after worker crashed (no worker callback!)
      await storageService.putObject({
        key,
        body: Buffer.from(`%PDF-1.7\n%late-${opType}`),
        contentType: 'application/pdf',
        overwrite: true,
      });

      // Reconciliation recognizes pending tombstone and does not treat it as unrelated orphan
      const recon = await reconciliationService.reconcileOrganizationStorage({
        organizationId: orgId,
        dryRun: false,
        gracePeriodMs: 0,
      });
      expect(recon.deletedKeys).not.toContain(key);
      expect(await storageService.objectExists(key)).toBe(true);

      // Pass 3: cleanup discovers late object via tombstone, deletes it, marks CLEANED, never touches reservedBytes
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
      expect(finalRow.cleanupCompletedAt).toBeTruthy();
      await expectZeroDrift(orgId);
    }
  });

  it('Test C & D & E & G — Handles cleanup retry failure, concurrent cleanup workers, committed version protection, and crash boundaries', async () => {
    // Test C: Physical delete failure keeps FAILED_RETRYABLE tombstone; retry succeeds without double-releasing
    const failKey = `${orgId}/v98-retry-${randomUUID()}.pdf`;
    const failRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 180,
      attemptStorageKey: failKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await storageService.putObject({
      key: failKey,
      body: Buffer.from('%PDF-1.7\n%fail-delete'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const delSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockRejectedValueOnce(new Error('Simulated disk busy'));
    const failPass = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(failPass.failed).toBe(1);
    delSpy.mockRestore();

    const failRow = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: failRes.id },
    });
    expect(failRow.cleanupState).toBe('FAILED_RETRYABLE');
    expect(failRow.cleanupPending).toBe(true);
    expect(failRow.quotaReleased).toBe(false);
    await expectZeroDrift(orgId);

    // Concurrent cleanup workers (Test D) -> exactly one cleans & releases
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
    await expectZeroDrift(orgId);

    // Test E: Committed DocumentVersion protection
    const protRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 90,
      attemptStorageKey: v1Key,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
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
    await expectZeroDrift(orgId);

    // Test G: Crash after physical deletion before cleanup completion (tombstone finalized on next pass)
    const crashKey = `${orgId}/v97-crash-tomb-${randomUUID()}.pdf`;
    const crashRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 111,
      attemptStorageKey: crashKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    // Simulate quota already released, object deleted, crashed before cleanupState=CLEANED, ioCompletedAt set
    await prisma.documentStorageReservation.update({
      where: { id: crashRes.id },
      data: {
        quotaReleased: true,
        cleanupPending: true,
        cleanupState: 'UNCERTAIN_LATE_WRITE',
        ioCompletedAt: new Date(),
        ioOutcome: 'PROVIDER_CONFIRMED_FAILURE',
      },
    });
    await quotaService.withOrganizationQuotaLock(orgId, async (tx, usage) => {
      await tx.documentStorageUsage.update({
        where: { organizationId: orgId },
        data: { reservedBytes: usage.reservedBytes - BigInt(111) },
      });
    });

    const crashPass = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(crashPass.recheckedPending).toBe(1);
    const crashRow = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: crashRes.id },
    });
    expect(crashRow.cleanupState).toBe('CLEANED');
    expect(crashRow.cleanupPending).toBe(false);
    await expectZeroDrift(orgId);
  });
});
