import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import {
  StorageAccessDeniedError,
  StorageError,
  StoragePathTraversalError,
  StorageProviderUnavailableError,
  StorageTimeoutError,
} from '../src/modules/documents/storage/storage-errors';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { DocumentVersionService } from '../src/modules/documents/versioning/document-version.service';

type HttpServer = Parameters<typeof request>[0];

describe('I/O Completion Evidence & Provider Outcome Classification (Module 19 Phase 6.4.2.6 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let quotaService: StorageQuotaService;
  let reconciliationQuota: ReconciliationQuotaService;
  let versionService: DocumentVersionService;
  let storageService: DocumentStorageService;

  let orgId = '';
  let userId = '';
  let docId = '';
  let v1Key = '';

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase6426 1 >>\n%%EOF\n');
  const pdfSha1 = createHash('sha256').update(pdfBytes1).digest('hex');

  const pdfBytes2 = Buffer.from(
    '%PDF-1.7\n<< /Phase6426 2 /Payload "evidence-v2" >>\n%%EOF\n',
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
        email: `p6426-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6426',
        organizationName: `Optica P6426 ${suffix}`,
        branchName: 'P6426 HQ',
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
    const tenantToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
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
        title: 'Phase 6.4.2.6 Base Doc',
        originalFileName: 'base-6426.pdf',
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

  it('A & B — Definitive provider success and definitive provider failure with absent object finalize safely to CLEANED', async () => {
    // A: PROVIDER_CONFIRMED_SUCCESS + absent object
    const keyA = `${orgId}/v99-conf-succ-${randomUUID()}.pdf`;
    const resA = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 100,
      attemptStorageKey: keyA,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await quotaService.markVersionIoCompleted({
      organizationId: orgId,
      reservationId: resA.id,
      outcome: 'PROVIDER_CONFIRMED_SUCCESS',
    });

    const recA = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(recA.released).toBe(1);
    const rowA = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: resA.id },
    });
    expect(rowA.ioCompletedAt).toBeTruthy();
    expect(rowA.cleanupState).toBe('CLEANED');
    expect(rowA.cleanupPending).toBe(false);

    // B: Definitive provider terminal failure (StorageAccessDeniedError) via uploadNewVersion
    const putSpy = jest
      .spyOn(storageService, 'putObject')
      .mockRejectedValueOnce(new StorageAccessDeniedError('Access denied'));

    await expect(
      versionService.uploadNewVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        {
          originalFileName: 'denied.pdf',
          declaredMimeType: 'application/pdf',
          declaredSizeBytes: pdfBytes2.length,
          expectedSha256: pdfSha2,
          stream: Readable.from([pdfBytes2]),
        },
      ),
    ).rejects.toThrow(StorageAccessDeniedError);
    putSpy.mockRestore();

    const rowB = await prisma.documentStorageReservation.findFirstOrThrow({
      where: { organizationId: orgId, ioOutcome: 'PROVIDER_CONFIRMED_FAILURE' },
      orderBy: { createdAt: 'desc' },
    });
    expect(rowB.ioCompletedAt).toBeTruthy();
    expect(rowB.cleanupState).toBe('CLEANED');
    expect(rowB.cleanupPending).toBe(false);
    await expectZeroDrift(orgId);
  });

  it('C, D, E, F, G — Client timeout and connection loss keep ioCompletedAt=null and preserve UNCERTAIN_LATE_WRITE; late object is cleaned without double release', async () => {
    // C: Client timeout on putObject -> CLIENT_TIMEOUT, ioCompletedAt=null, preserved UNCERTAIN_LATE_WRITE
    const putTimeoutSpy = jest
      .spyOn(storageService, 'putObject')
      .mockRejectedValueOnce(new StorageTimeoutError('Mocked S3 timeout'));
    // Simulate compensation deleteObject also failing or object absent after release
    await expect(
      versionService.uploadNewVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        {
          originalFileName: 'timeout.pdf',
          declaredMimeType: 'application/pdf',
          declaredSizeBytes: pdfBytes2.length,
          expectedSha256: pdfSha2,
          stream: Readable.from([pdfBytes2]),
        },
      ),
    ).rejects.toThrow(StorageTimeoutError);
    putTimeoutSpy.mockRestore();

    const rowTimeout = await prisma.documentStorageReservation.findFirstOrThrow(
      {
        where: { organizationId: orgId, ioOutcome: 'CLIENT_TIMEOUT' },
        orderBy: { createdAt: 'desc' },
      },
    );
    expect(rowTimeout.ioCompletedAt).toBeNull();

    // Mark as UNCERTAIN_LATE_WRITE (e.g., as recovery after grace) and verify absent object does NOT finalize it to CLEANED
    await prisma.documentStorageReservation.update({
      where: { id: rowTimeout.id },
      data: { cleanupPending: true, cleanupState: 'UNCERTAIN_LATE_WRITE' },
    });
    const recTimeout = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(recTimeout.recheckedPending).toBeGreaterThanOrEqual(1);

    const rowTimeoutAfter =
      await prisma.documentStorageReservation.findUniqueOrThrow({
        where: { id: rowTimeout.id },
      });
    expect(rowTimeoutAfter.cleanupState).toBe('UNCERTAIN_LATE_WRITE');
    expect(rowTimeoutAfter.cleanupPending).toBe(true);

    // E: Late object appears after timeout -> recovery discovers and deletes it without double-releasing quota
    const lateKey = rowTimeoutAfter.attemptStorageKey as string;
    await storageService.putObject({
      key: lateKey,
      body: Buffer.from('%PDF-1.7\n%late-after-timeout'),
      contentType: 'application/pdf',
      overwrite: true,
    });
    const recLate = await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    expect(recLate.lateCleaned).toBe(1);
    expect(recLate.released).toBe(0);
    expect(await storageService.objectExists(lateKey)).toBe(false);
    await expectZeroDrift(orgId);

    // D: Connection loss on copyObject -> CONNECTION_LOST, ioCompletedAt=null, remains UNCERTAIN_LATE_WRITE
    // First upload a real v2 so restoreVersion runs copyObject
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

    const copyLostSpy = jest
      .spyOn(storageService, 'copyObject')
      .mockRejectedValueOnce(
        new StorageProviderUnavailableError('Mocked connection reset'),
      );
    await expect(
      versionService.restoreVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        1,
        'Connection loss test',
      ),
    ).rejects.toThrow(StorageProviderUnavailableError);
    copyLostSpy.mockRestore();

    const rowLost = await prisma.documentStorageReservation.findFirstOrThrow({
      where: { organizationId: orgId, ioOutcome: 'CONNECTION_LOST' },
      orderBy: { createdAt: 'desc' },
    });
    expect(rowLost.ioCompletedAt).toBeNull();

    // F & G: Committed version v1Key remains protected & repeated recovery never double-releases quota
    expect(await storageService.objectExists(v1Key)).toBe(true);
    await versionService.recoverAbandonedVersionReservations(
      orgId,
      50,
      120_000,
      60_000,
    );
    await expectZeroDrift(orgId);
  });

  it('Phase 6.4.2.7 — Keeps wrapped timeouts and wrapped connection failures uncertain, and handles pre-I/O and post-write validation stages accurately', async () => {
    // 1. Timeout wrapped inside StorageError('STORAGE_IO_ERROR') -> remains CLIENT_TIMEOUT (ioCompletedAt = null)
    const wrappedTimeoutSpy = jest
      .spyOn(storageService, 'putObject')
      .mockRejectedValueOnce(
        new StorageError('STORAGE_IO_ERROR', 'Wrapped timeout', {
          retryable: true,
          cause: new StorageTimeoutError('Inner timeout'),
        }),
      );
    await expect(
      versionService.uploadNewVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        {
          originalFileName: 'wrapped-timeout.pdf',
          declaredMimeType: 'application/pdf',
          declaredSizeBytes: pdfBytes2.length,
          expectedSha256: pdfSha2,
          stream: Readable.from([pdfBytes2]),
        },
      ),
    ).rejects.toThrow();
    wrappedTimeoutSpy.mockRestore();

    const wrappedTimeoutRow =
      await prisma.documentStorageReservation.findFirstOrThrow({
        where: { organizationId: orgId, ioOutcome: 'CLIENT_TIMEOUT' },
        orderBy: { createdAt: 'desc' },
      });
    expect(wrappedTimeoutRow.ioCompletedAt).toBeNull();

    // 2. Connection reset wrapped inside StorageError -> remains CONNECTION_LOST (ioCompletedAt = null)
    const connErr = Object.assign(new Error('socket hangup'), {
      code: 'ECONNRESET',
    });
    const wrappedConnSpy = jest
      .spyOn(storageService, 'copyObject')
      .mockRejectedValueOnce(
        new StorageError('STORAGE_IO_ERROR', 'Wrapped conn reset', {
          retryable: true,
          cause: connErr,
        }),
      );
    await expect(
      versionService.restoreVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        1,
        'Wrapped conn reset test',
      ),
    ).rejects.toThrow();
    wrappedConnSpy.mockRestore();

    const wrappedConnRow =
      await prisma.documentStorageReservation.findFirstOrThrow({
        where: { organizationId: orgId, ioOutcome: 'CONNECTION_LOST' },
        orderBy: { createdAt: 'desc' },
      });
    expect(wrappedConnRow.ioCompletedAt).toBeNull();

    // 3. Pre-I/O path/validation rejection -> PROVIDER_CONFIRMED_FAILURE, cleaned up cleanly
    const preIoSpy = jest
      .spyOn(storageService, 'putObject')
      .mockRejectedValueOnce(new StoragePathTraversalError('Unsafe key'));
    await expect(
      versionService.uploadNewVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        {
          originalFileName: 'unsafe.pdf',
          declaredMimeType: 'application/pdf',
          declaredSizeBytes: pdfBytes2.length,
          stream: Readable.from([pdfBytes2]),
        },
      ),
    ).rejects.toThrow(StoragePathTraversalError);
    preIoSpy.mockRestore();

    const preIoRow = await prisma.documentStorageReservation.findFirstOrThrow({
      where: {
        organizationId: orgId,
        ioOutcome: 'PROVIDER_CONFIRMED_FAILURE',
      },
      orderBy: { createdAt: 'desc' },
    });
    expect(preIoRow.ioCompletedAt).toBeTruthy();
    expect(preIoRow.cleanupState).toBe('CLEANED');
    expect(
      await storageService.objectExists(preIoRow.attemptStorageKey as string),
    ).toBe(false);

    // 4. Post-write validation failure (invalid PDF signature written by putObject, rejected after putObject)
    //    -> ioOutcome is PROVIDER_CONFIRMED_SUCCESS (object was written), compensation deletes object, zero drift
    const badPdf = Buffer.from('NOT-A-VALID-PDF-PAYLOAD-123456');
    await expect(
      versionService.uploadNewVersion(
        {
          organizationId: orgId,
          branchId: null,
          userId,
          permissions: ['documents.upload'],
        },
        docId,
        {
          originalFileName: 'bad-sig.pdf',
          declaredMimeType: 'application/pdf',
          declaredSizeBytes: badPdf.length,
          stream: Readable.from([badPdf]),
        },
      ),
    ).rejects.toThrow();

    const postWriteRow =
      await prisma.documentStorageReservation.findFirstOrThrow({
        where: {
          organizationId: orgId,
          ioOutcome: 'PROVIDER_CONFIRMED_SUCCESS',
          quotaCommitted: false,
        },
        orderBy: { createdAt: 'desc' },
      });
    expect(postWriteRow.ioCompletedAt).toBeTruthy();
    expect(postWriteRow.cleanupState).toBe('CLEANED');
    expect(
      await storageService.objectExists(
        postWriteRow.attemptStorageKey as string,
      ),
    ).toBe(false);
    await expectZeroDrift(orgId);
  });
});
