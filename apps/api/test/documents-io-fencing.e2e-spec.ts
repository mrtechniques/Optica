import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { DocumentVersionService } from '../src/modules/documents/versioning/document-version.service';

type HttpServer = Parameters<typeof request>[0];

function createDeferred<T = void>() {
  let resolve!: (val: T | PromiseLike<T>) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('In-Flight Storage I/O Fencing & Late Write Recovery (Module 19 Phase 6.4.2.3 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let quotaService: StorageQuotaService;
  let reconciliationQuota: ReconciliationQuotaService;
  let versionService: DocumentVersionService;
  let storageService: DocumentStorageService;

  let orgId = '';
  let userId = '';
  let tenantToken = '';
  let docId = '';

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase6423 1 >>\n%%EOF\n');
  const pdfSha1 = createHash('sha256').update(pdfBytes1).digest('hex');

  const pdfBytes2 = Buffer.from(
    '%PDF-1.7\n<< /Phase6423 2 /Payload "delayed-v2" >>\n%%EOF\n',
  );
  const pdfSha2 = createHash('sha256').update(pdfBytes2).digest('hex');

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

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6423-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6423',
        organizationName: `Optica P6423 ${suffix}`,
        branchName: 'P6423 HQ',
      })
      .expect(201);
    const regBody = reg.body as {
      data?: {
        accessToken: string;
        user?: { id: string };
        context?: { organizationId: string };
      };
      accessToken?: string;
      user?: { id: string };
      context?: { organizationId: string };
    };
    tenantToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';
    userId = regBody.data?.user?.id ?? regBody.user?.id ?? '';

    const sess = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Phase 6.4.2.3 Base Doc',
        originalFileName: 'base-6423.pdf',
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

  it('Test A — Delayed upload: recovery defers within I/O grace window, stale commit is rejected, physical object is cleaned up', async () => {
    const ioEntered = createDeferred<string>();
    const ioResume = createDeferred<void>();
    const origPut = storageService.putObject.bind(storageService);
    const putSpy = jest
      .spyOn(storageService, 'putObject')
      .mockImplementation(async (input) => {
        ioEntered.resolve(input.key);
        await ioResume.promise;
        return origPut(input);
      });

    const uploadPromise = versionService.uploadNewVersion(
      {
        organizationId: orgId,
        branchId: null,
        userId,
        permissions: ['documents.upload'],
      },
      docId,
      {
        originalFileName: 'delayed-v2.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes2.length,
        expectedSha256: pdfSha2,
        stream: Readable.from([pdfBytes2]),
      },
    );

    const attemptKey = await ioEntered.promise;

    // Expire worker lease while putObject is paused inside I/O
    await prisma.documentStorageReservation.updateMany({
      where: { organizationId: orgId, attemptStorageKey: attemptKey },
      data: { leaseExpiresAt: new Date(Date.now() - 5_000) },
    });

    // Recovery runs within grace window (60s): MUST defer, NOT release quota prematurely
    const recDuringGrace =
      await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
    expect(recDuringGrace.deferredInFlight).toBe(1);
    expect(recDuringGrace.released).toBe(0);

    // Resume delayed physical write -> worker's commit fails because lease expired -> object deleted & quota released
    ioResume.resolve();
    await expect(uploadPromise).rejects.toThrow();
    putSpy.mockRestore();

    expect(await storageService.objectExists(attemptKey)).toBe(false);
    const cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.reservedBytes).toBe(BigInt(0));
  });

  it('Test B — Delayed restoration: recovery defers within grace window, stale restore cannot commit, physical object cleaned up', async () => {
    // First upload a real v2 so restoring v1 is not a no-op
    await versionService.uploadNewVersion(
      {
        organizationId: orgId,
        branchId: null,
        userId,
        permissions: ['documents.upload'],
      },
      docId,
      {
        originalFileName: 'real-v2.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes2.length,
        expectedSha256: pdfSha2,
        stream: Readable.from([pdfBytes2]),
      },
    );

    const copyEntered = createDeferred<string>();
    const copyResume = createDeferred<void>();
    const origCopy = storageService.copyObject.bind(storageService);
    const copySpy = jest
      .spyOn(storageService, 'copyObject')
      .mockImplementation(async (input) => {
        copyEntered.resolve(input.destinationKey);
        await copyResume.promise;
        return origCopy(input);
      });

    const restorePromise = versionService.restoreVersion(
      {
        organizationId: orgId,
        branchId: null,
        userId,
        permissions: ['documents.upload'],
      },
      docId,
      1,
      'Delayed restore test',
    );

    const copiedKey = await copyEntered.promise;
    await prisma.documentStorageReservation.updateMany({
      where: { organizationId: orgId, attemptStorageKey: copiedKey },
      data: { leaseExpiresAt: new Date(Date.now() - 5_000) },
    });

    const recDuringGrace =
      await versionService.recoverAbandonedVersionReservations(
        orgId,
        50,
        120_000,
        60_000,
      );
    expect(recDuringGrace.deferredInFlight).toBe(1);
    expect(recDuringGrace.released).toBe(0);

    copyResume.resolve();
    await expect(restorePromise).rejects.toThrow();
    copySpy.mockRestore();

    expect(await storageService.objectExists(copiedKey)).toBe(false);
    await expectZeroDrift(orgId);
  });

  it('Test C — Recovery ownership takeover: Worker A paused in delete loses expired claim to Worker B and cannot release', async () => {
    const key = `${orgId}/v99-takeover-${randomUUID()}.pdf`;
    const res = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 222,
      attemptStorageKey: key,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000, // past grace window
    });
    await storageService.putObject({
      key,
      body: Buffer.from('%PDF-1.7\n%takeover'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const claimA = randomUUID();
    expect(
      await quotaService.claimVersionReservationForRecovery({
        organizationId: orgId,
        reservationId: res.id,
        claimToken: claimA,
        claimTtlMs: -1_000, // immediately expired for deterministic takeover
        ioGracePeriodMs: 60_000,
      }),
    ).toBe(true);

    // Worker B takes over expired claimA
    const claimB = randomUUID();
    expect(
      await quotaService.claimVersionReservationForRecovery({
        organizationId: orgId,
        reservationId: res.id,
        claimToken: claimB,
        claimTtlMs: 60_000,
        ioGracePeriodMs: 60_000,
      }),
    ).toBe(true);

    // Stale Worker A cannot pass validity check or release quota
    expect(await quotaService.isVersionRecoveryClaimValid(res.id, claimA)).toBe(
      false,
    );
    expect(
      await quotaService.releaseVersionReservation({
        organizationId: orgId,
        reservationId: res.id,
        recoveryClaimToken: claimA,
        markExpired: true,
      }),
    ).toBe(false);

    // Worker B completes deletion and quota release
    await storageService.deleteObject(key);
    expect(
      await quotaService.releaseVersionReservation({
        organizationId: orgId,
        reservationId: res.id,
        recoveryClaimToken: claimB,
        markExpired: true,
      }),
    ).toBe(true);
    await expectZeroDrift(orgId);
  });

  it('Test D — Late object creation: late write after quota release is detected and removed without double-releasing quota', async () => {
    const key = `${orgId}/v98-late-write-${randomUUID()}.pdf`;
    const res = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 333,
      attemptStorageKey: key,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });

    // First recovery runs before late write arrives -> releases quota
    const firstRec = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(firstRec.released).toBe(1);
    await expectZeroDrift(orgId);

    // Simulate late physical write arriving afterwards and initial compensation delete failing
    await storageService.putObject({
      key,
      body: Buffer.from('%PDF-1.7\n%late-write'),
      contentType: 'application/pdf',
      overwrite: true,
    });
    await quotaService.markVersionLateWriteCleanupPending({
      organizationId: orgId,
      reservationId: res.id,
      failureReason: 'Simulated late write delete failure',
    });

    // Second recovery detects cleanupPending=true, deletes late object, clears flag, does NOT double-release reservedBytes
    const secondRec = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(secondRec.lateCleaned).toBe(1);
    expect(secondRec.released).toBe(0);
    expect(await storageService.objectExists(key)).toBe(false);
    await expectZeroDrift(orgId);
  });

  it('Test E — Crash recovery: process failure after physical deletion before DB finalization recovers idempotently once', async () => {
    const key = `${orgId}/v97-crash-after-del-${randomUUID()}.pdf`;
    const res = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 444,
      attemptStorageKey: key,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });

    // Simulate worker claimed recovery, deleted physical object, then crashed with expired claim
    await prisma.documentStorageReservation.update({
      where: { id: res.id },
      data: {
        recoveryClaimToken: randomUUID(),
        recoveryClaimExpiresAt: new Date(Date.now() - 5_000),
        cleanupPending: true,
      },
    });
    expect(await storageService.objectExists(key)).toBe(false);

    // Recovery runs again -> idempotently completes and releases 444 bytes once
    const rec = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(rec.released).toBe(1);
    await expectZeroDrift(orgId);

    // Running again is a no-op
    const rec2 = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(rec2.released).toBe(0);
    await expectZeroDrift(orgId);
  });
});
