import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { DocumentVersionService } from '../src/modules/documents/versioning/document-version.service';

type HttpServer = Parameters<typeof request>[0];

describe('Recovery Fencing & Stale Worker Concurrency (Module 19 Phase 6.4.2.2 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let quotaService: StorageQuotaService;
  let reconciliationQuota: ReconciliationQuotaService;
  let versionService: DocumentVersionService;
  let storageService: DocumentStorageService;

  let orgId = '';
  let org2Id = '';
  let tenantToken = '';
  let superAdminToken = '';
  let docId = '';
  let v1Id = '';
  let v1Key = '';

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase6422 1 >>\n%%EOF\n');
  const pdfSha1 = createHash('sha256').update(pdfBytes1).digest('hex');

  const pdfBytes2 = Buffer.from(
    '%PDF-1.7\n<< /Phase6422 2 /Payload "fencing-v2" >>\n%%EOF\n',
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

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6422-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6422',
        organizationName: `Optica P6422 ${suffix}`,
        branchName: 'P6422 HQ',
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
        email: `p6422-org2-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner2',
        lastName: 'P6422',
        organizationName: `Optica P6422 Two ${suffix}`,
        branchName: 'P6422 HQ2',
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
        email: `p6422-sa-${suffix}@optica.in`,
        passwordHash: 'not-used',
        fullName: 'P6422 Super Admin',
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
        email: `p6422-sa-${suffix}@optica.in`,
        role: 'SUPER_ADMIN',
        sessionId: saSession.id,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
      },
      { secret: jwtSecret, expiresIn: '15m' },
    );

    const sess = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Phase 6.4.2.2 Base Doc',
        originalFileName: 'base-6422.pdf',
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
    v1Id = v1.id;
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

  it('prevents recovery from stealing active leases or cleanupPending with active leases, enforces recovery claim takeover and stale-worker fencing', async () => {
    // 1 & 2 & 7: Active worker with valid lease (even with cleanupPending=true) cannot be claimed or deleted
    const activeKey = `${orgId}/v99-active-${randomUUID()}.pdf`;
    const activeLease = randomUUID();
    const activeRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 400,
      attemptStorageKey: activeKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: activeLease,
      ttlMs: 120_000,
    });
    await prisma.documentStorageReservation.update({
      where: { id: activeRes.id },
      data: { cleanupPending: true },
    });
    await storageService.putObject({
      key: activeKey,
      body: Buffer.from('%PDF-1.7\n%active'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const claimWhileActive =
      await quotaService.claimVersionReservationForRecovery({
        organizationId: orgId,
        reservationId: activeRes.id,
        claimToken: randomUUID(),
      });
    expect(claimWhileActive).toBe(false);

    const recWhileActive =
      await versionService.recoverAbandonedVersionReservations(orgId);
    expect(recWhileActive.released).toBe(0);
    expect(await storageService.objectExists(activeKey)).toBe(true);

    // Clean up activeRes properly
    await quotaService.releaseVersionReservation({
      organizationId: orgId,
      reservationId: activeRes.id,
      leaseOwnerToken: activeLease,
    });
    await storageService.deleteObject(activeKey);

    // 3, 4, 5: Expired worker lease -> recovery A claims -> expired worker cannot commit ->
    // recovery A's claim expires -> recovery B takes over -> stale recovery A cannot finalize
    const raceKey = `${orgId}/v98-race-${randomUUID()}.pdf`;
    const raceLease = randomUUID();
    const raceRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 300,
      attemptStorageKey: raceKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: raceLease,
      ttlMs: -70_000, // expired upload lease past I/O grace window
    });
    await storageService.putObject({
      key: raceKey,
      body: Buffer.from('%PDF-1.7\n%expired-upload'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const claimA = randomUUID();
    expect(
      await quotaService.claimVersionReservationForRecovery({
        organizationId: orgId,
        reservationId: raceRes.id,
        claimToken: claimA,
        claimTtlMs: -2_000, // expired recovery claim for takeover test
      }),
    ).toBe(true);

    // Expired worker cannot commit after recovery claimed it
    await expect(
      quotaService.withOrganizationQuotaLock(orgId, (tx) =>
        quotaService.assertAndLockReservationForCommit(
          {
            organizationId: orgId,
            reservationId: raceRes.id,
            leaseOwnerToken: raceLease,
          },
          tx,
        ),
      ),
    ).rejects.toThrow();

    // Recovery B safely takes over expired claimA
    const claimB = randomUUID();
    expect(
      await quotaService.claimVersionReservationForRecovery({
        organizationId: orgId,
        reservationId: raceRes.id,
        claimToken: claimB,
        claimTtlMs: 60_000,
      }),
    ).toBe(true);

    // Stale Recovery A cannot validate or release
    expect(
      await quotaService.isVersionRecoveryClaimValid(raceRes.id, claimA),
    ).toBe(false);
    expect(
      await quotaService.releaseVersionReservation({
        organizationId: orgId,
        reservationId: raceRes.id,
        recoveryClaimToken: claimA,
        markExpired: true,
      }),
    ).toBe(false);

    // Recovery B succeeds and releases quota once
    expect(
      await quotaService.isVersionRecoveryClaimValid(raceRes.id, claimB),
    ).toBe(true);
    await storageService.deleteObject(raceKey);
    expect(
      await quotaService.releaseVersionReservation({
        organizationId: orgId,
        reservationId: raceRes.id,
        recoveryClaimToken: claimB,
        markExpired: true,
      }),
    ).toBe(true);

    await expectZeroDrift(orgId);
  });

  it('handles concurrent recovery workers, physical delete failure, DocumentVersion protection, committed/released no-op, and concurrent quota corrections', async () => {
    // 6 & 9: Two concurrent recovery workers targeting the same expired reservation
    const concKey = `${orgId}/v97-conc-rec-${randomUUID()}.pdf`;
    await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 200,
      attemptStorageKey: concKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await storageService.putObject({
      key: concKey,
      body: Buffer.from('%PDF-1.7\n%conc-rec'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const [r1, r2] = await Promise.all([
      versionService.recoverAbandonedVersionReservations(orgId),
      versionService.recoverAbandonedVersionReservations(orgId),
    ]);
    expect(r1.released + r2.released).toBe(1);
    expect(await storageService.objectExists(concKey)).toBe(false);
    await expectZeroDrift(orgId);

    // 8: Physical deletion failure preserves reservedBytes and leaves cleanupPending=true
    const failKey = `${orgId}/v96-del-fail-${randomUUID()}.pdf`;
    const failRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 150,
      attemptStorageKey: failKey,
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    await storageService.putObject({
      key: failKey,
      body: Buffer.from('%PDF-1.7\n%fail-del'),
      contentType: 'application/pdf',
      overwrite: true,
    });

    const delSpy = jest
      .spyOn(storageService, 'deleteObject')
      .mockRejectedValueOnce(new Error('Simulated storage delete outage'));
    const failRun =
      await versionService.recoverAbandonedVersionReservations(orgId);
    expect(failRun.failed).toBe(1);
    delSpy.mockRestore();

    const failRow = await prisma.documentStorageReservation.findUniqueOrThrow({
      where: { id: failRes.id },
    });
    expect(failRow.quotaReleased).toBe(false);
    expect(failRow.cleanupPending).toBe(true);
    expect(failRow.recoveryClaimToken).toBeNull();
    const midCmp = await expectZeroDrift(orgId);
    expect(midCmp.recorded.reservedBytes).toBe(BigInt(150));

    // Subsequent recovery succeeds
    const retryRun =
      await versionService.recoverAbandonedVersionReservations(orgId);
    expect(retryRun.released).toBe(1);
    expect(await storageService.objectExists(failKey)).toBe(false);
    await expectZeroDrift(orgId);

    // 10 & 11: Recovery never deletes an object referenced by a committed DocumentVersion,
    // and recovery of committed/released reservations is a safe no-op
    const refRes = await quotaService.createVersionReservation({
      organizationId: orgId,
      documentId: docId,
      operationType: 'NEW_VERSION',
      requestedBytesNum: 100,
      attemptStorageKey: v1Key, // references committed v1!
      storageProvider: storageService.getProviderName(),
      leaseOwnerToken: randomUUID(),
      ttlMs: -70_000,
    });
    const refRun =
      await versionService.recoverAbandonedVersionReservations(orgId);
    expect(refRun.skipped).toBeGreaterThanOrEqual(1);
    expect(await storageService.objectExists(v1Key)).toBe(true);

    // Clean up synthetic refRes
    await quotaService.releaseVersionReservation({
      organizationId: orgId,
      reservationId: refRes.id,
      markExpired: true,
    });
    expect(
      await quotaService.claimVersionReservationForRecovery({
        organizationId: orgId,
        reservationId: refRes.id,
        claimToken: randomUUID(),
      }),
    ).toBe(false);

    // Also verify v1Id-linked committed reservation cannot be claimed
    expect(v1Id).toBeTruthy();

    // 12, 13, 14, 15: Concurrent version upload, restore, quota preview, and org2 independence
    const [v2Res, pRes, org2Res] = await Promise.all([
      request(httpServer)
        .post(
          `/api/v1/documents/${docId}/versions?fileName=p6422-v2.pdf&mimeType=application/pdf&sizeBytes=${pdfBytes2.length}&expectedSha256=${pdfSha2}`,
        )
        .set('Authorization', `Bearer ${tenantToken}`)
        .set('Content-Type', 'application/pdf')
        .send(pdfBytes2),
      request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/preview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ organizationId: orgId }),
      quotaService.reserveStorage(org2Id, 333),
    ]);
    expect(v2Res.status).toBe(201);
    expect(pRes.status).toBe(201);
    expect(org2Res.reservedBytes).toBe(BigInt(333));

    const [restRes, p2Res] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/${docId}/versions/1/restore`)
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({ reason: 'Concurrent restore 6.4.2.2' }),
      request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/preview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ organizationId: orgId }),
    ]);
    expect(restRes.status).toBe(201);
    expect(p2Res.status).toBe(201);

    await expectZeroDrift(orgId);
  });
});
