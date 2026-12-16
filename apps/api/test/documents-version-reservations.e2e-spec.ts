import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import { PassThrough } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { StorageReconciliationService } from '../src/modules/documents/upload/storage-reconciliation.service';
import { DocumentVersionService } from '../src/modules/documents/versioning/document-version.service';

type HttpServer = Parameters<typeof request>[0];

describe('Durable Version Upload Reservations & Concurrency (Module 19 Phase 6.4.2.1 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let quotaService: StorageQuotaService;
  let reconciliationQuota: ReconciliationQuotaService;
  let versionService: DocumentVersionService;
  let storageService: DocumentStorageService;
  let reconciliationService: StorageReconciliationService;

  let orgId = '';
  let org2Id = '';
  let tenantToken = '';
  let superAdminToken = '';
  let docId = '';

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase6421 1 >>\n%%EOF\n');
  const pdfSha1 = createHash('sha256').update(pdfBytes1).digest('hex');

  const pdfBytes2 = Buffer.from(
    '%PDF-1.7\n<< /Phase6421 2 /Payload "version-two-test" >>\n%%EOF\n',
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
    jwtService = app.get(JwtService);
    quotaService = app.get(StorageQuotaService);
    reconciliationQuota = app.get(ReconciliationQuotaService);
    versionService = app.get(DocumentVersionService);
    storageService = app.get(DocumentStorageService);
    reconciliationService = app.get(StorageReconciliationService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6421-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6421',
        organizationName: `Optica P6421 ${suffix}`,
        branchName: 'P6421 HQ',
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
        email: `p6421-org2-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner2',
        lastName: 'P6421',
        organizationName: `Optica P6421 Two ${suffix}`,
        branchName: 'P6421 HQ2',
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

    const saId = randomUUID();
    await prisma.platformAdministrator.create({
      data: {
        id: saId,
        email: `p6421-sa-${suffix}@optica.in`,
        passwordHash: 'not-used',
        fullName: 'P6421 Super Admin',
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
      },
    });
    const saSession = await prisma.platformSession.create({
      data: {
        adminId: saId,
        refreshToken: `refresh-sa-${saId}`,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    superAdminToken = jwtService.sign(
      {
        sub: saId,
        email: `p6421-sa-${suffix}@optica.in`,
        role: 'SUPER_ADMIN',
        sessionId: saSession.id,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
      },
      { secret: jwtSecret, expiresIn: '15m' },
    );

    // Seed initial document via upload session
    const sess = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Phase 6.4.2.1 Base Doc',
        originalFileName: 'base-v1.pdf',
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

  it('enforces durable reservation invariants: commit once, release once, lease expiry, stale worker rejection, and active preservation during reconciliation', async () => {
    const attemptKey = `${orgId}/v99-durable-test-${randomUUID()}.pdf`;
    const leaseToken = randomUUID();
    const res = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 1024,
      attemptStorageKey: attemptKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: leaseToken,
    });

    // Active reservation is counted in authoritative expected.reservedBytes -> zero drift!
    let cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.reservedBytes).toBe(BigInt(1024));

    // Quota correction preview preserves legitimate active version reservation
    const prev = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    expect(
      (prev.body as { expectedReservedBytes: string }).expectedReservedBytes,
    ).toBe('1024');
    expect((prev.body as { hasDrift: boolean }).hasDrift).toBe(false);

    // Reconciliation during active streaming preserves attemptKey object
    await storageService.putObject({
      key: attemptKey,
      body: Buffer.from('%PDF-1.7\n%active-stream'),
      contentType: 'application/pdf',
      overwrite: true,
    });
    const reconRes = await reconciliationService.reconcileOrganizationStorage({
      organizationId: orgId,
      dryRun: false,
      gracePeriodMs: 0,
    });
    expect(reconRes.deletedKeys).not.toContain(attemptKey);
    expect(await storageService.objectExists(attemptKey)).toBe(true);

    // Stale worker with wrong leaseOwnerToken cannot commit
    const v1 = await prisma.documentVersion.findFirstOrThrow({
      where: { documentId: docId },
    });
    await expect(
      quotaService.withOrganizationQuotaLock(orgId, (tx) =>
        quotaService.commitVersionReservation(
          {
            organizationId: orgId,
            reservationId: res.id,
            leaseOwnerToken: 'stale-wrong-token',
            actualBytes: BigInt(1024),
            resultingVersionId: v1.id,
          },
          tx,
        ),
      ),
    ).rejects.toThrow();

    // Two concurrent workers attempting to release the same reservation -> exactly one succeeds
    const [rel1, rel2] = await Promise.all([
      quotaService.releaseVersionReservation({
        organizationId: orgId,
        reservationId: res.id,
        leaseOwnerToken: leaseToken,
        failureReason: 'Test release 1',
      }),
      quotaService.releaseVersionReservation({
        organizationId: orgId,
        reservationId: res.id,
        leaseOwnerToken: leaseToken,
        failureReason: 'Test release 2',
      }),
    ]);
    expect([rel1, rel2].filter(Boolean).length).toBe(1);
    await storageService.deleteObject(attemptKey).catch(() => undefined);

    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.reservedBytes).toBe(BigInt(0));

    // Released reservation cannot later be committed
    await expect(
      quotaService.withOrganizationQuotaLock(orgId, (tx) =>
        quotaService.commitVersionReservation(
          {
            organizationId: orgId,
            reservationId: res.id,
            leaseOwnerToken: leaseToken,
            actualBytes: BigInt(1024),
            resultingVersionId: v1.id,
          },
          tx,
        ),
      ),
    ).rejects.toThrow();

    // Expired lease cannot be committed
    const expKey = `${orgId}/v98-expired-${randomUUID()}.pdf`;
    const expLease = randomUUID();
    const expRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 512,
      attemptStorageKey: expKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: expLease,
      ttlMs: -70_000, // already expired lease past I/O grace window
    });
    await expect(
      quotaService.withOrganizationQuotaLock(orgId, (tx) =>
        quotaService.commitVersionReservation(
          {
            organizationId: orgId,
            reservationId: expRes.id,
            leaseOwnerToken: expLease,
            actualBytes: BigInt(512),
            resultingVersionId: v1.id,
          },
          tx,
        ),
      ),
    ).rejects.toThrow();

    // Two concurrent workers attempting to commit the same valid reservation -> only one succeeds
    const cKey = `${orgId}/v97-commit-race-${randomUUID()}.pdf`;
    const cLease = randomUUID();
    const cRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 256,
      attemptStorageKey: cKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: cLease,
    });
    const [c1, c2] = await Promise.allSettled([
      quotaService.withOrganizationQuotaLock(orgId, (tx) =>
        quotaService.commitVersionReservation(
          {
            organizationId: orgId,
            reservationId: cRes.id,
            leaseOwnerToken: cLease,
            actualBytes: BigInt(256),
            resultingVersionId: v1.id,
          },
          tx,
        ),
      ),
      quotaService.withOrganizationQuotaLock(orgId, (tx) =>
        quotaService.commitVersionReservation(
          {
            organizationId: orgId,
            reservationId: cRes.id,
            leaseOwnerToken: cLease,
            actualBytes: BigInt(256),
            resultingVersionId: v1.id,
          },
          tx,
        ),
      ),
    ]);
    expect([c1, c2].filter((r) => r.status === 'fulfilled').length).toBe(1);
    expect([c1, c2].filter((r) => r.status === 'rejected').length).toBe(1);

    // Recover expired reservation (expRes) -> releases reservedBytes and deletes physical object if present
    await storageService.putObject({
      key: expKey,
      body: Buffer.from('%PDF-1.7\n%abandoned'),
      contentType: 'application/pdf',
      overwrite: true,
    });
    const recovery =
      await versionService.recoverAbandonedVersionReservations(orgId);
    expect(recovery.released).toBe(1);
    expect(await storageService.objectExists(expKey)).toBe(false);

    // Align synthetic commit cRes (used +256 without a new DocumentVersion row) back via QuotaCorrectionService execute
    const pClean = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: (pClean.body as { reportId: string }).reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Clean up synthetic commit test',
        idempotencyKey: `idem-clean-${Date.now()}`,
      })
      .expect(201);
    await expectZeroDrift(orgId);
  });

  it('handles concurrent version upload, restore, quota correction, multi-org isolation, and tenant authorization denial', async () => {
    // Concurrent version upload + restore + quota preview + org2 independent reservation
    const [v2Res, pRes, org2Res] = await Promise.all([
      request(httpServer)
        .post(
          `/api/v1/documents/${docId}/versions?fileName=p6421-v2.pdf&mimeType=application/pdf&sizeBytes=${pdfBytes2.length}&expectedSha256=${pdfSha2}`,
        )
        .set('Authorization', `Bearer ${tenantToken}`)
        .set('Content-Type', 'application/pdf')
        .send(pdfBytes2),
      request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/preview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ organizationId: orgId }),
      quotaService.reserveStorage(org2Id, 512),
    ]);

    expect(v2Res.status).toBe(201);
    expect(pRes.status).toBe(201);
    expect(org2Res.reservedBytes).toBe(BigInt(512));

    // Concurrent restore v1 + quota preview
    const [restRes, p2Res] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/${docId}/versions/1/restore`)
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({ reason: 'Concurrent restore' }),
      request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/preview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ organizationId: orgId }),
    ]);
    expect(restRes.status).toBe(201);
    expect(p2Res.status).toBe(201);

    await expectZeroDrift(orgId);

    // Tenant user cannot invoke platform quota correction endpoints (401/403)
    const denied = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ organizationId: orgId });
    expect([401, 403]).toContain(denied.status);
  });

  it('rejects version upload when Content-Length conflicts with declaredSizeBytes without leaking quota (Phase 6.4.4.2.5.2)', async () => {
    const payload = Buffer.from('%PDF-1.4\nversion-conflict-test\n%%EOF');
    const doc = await prisma.document.findUnique({ where: { id: docId } });
    const ctx = {
      organizationId: orgId,
      branchId: doc!.branchId,
      userId: doc!.uploadedById!,
      permissions: ['documents.upload'],
    };

    await expect(
      versionService.uploadNewVersion(ctx, docId, {
        originalFileName: 'conflict-v.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: payload.length,
        contentLength: payload.length + 10,
        stream: PassThrough.from([payload]),
      }),
    ).rejects.toThrow(/conflicts with declared version size/i);

    await expect(
      versionService.uploadNewVersion(ctx, docId, {
        originalFileName: 'negative-v.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: payload.length,
        contentLength: -1,
        stream: PassThrough.from([payload]),
      }),
    ).rejects.toThrow(/conflicts with declared version size/i);

    await expectZeroDrift(orgId);
  });
});
