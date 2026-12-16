import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { DocumentUploadService } from '../src/modules/documents/upload/document-upload.service';
import { UploadCleanupService } from '../src/modules/documents/upload/upload-cleanup.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { StorageReconciliationService } from '../src/modules/documents/upload/storage-reconciliation.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';
import { buildSyntheticZip } from '../src/modules/documents/validation/zip-ooxml.validator.spec';

type HttpServer = Parameters<typeof request>[0];

describe('Document Upload Pipeline, Validation & Quota (Module 19 Phase 4 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let cleanupService: UploadCleanupService;
  let quotaService: StorageQuotaService;
  let reconciliationService: StorageReconciliationService;
  let storageService: DocumentStorageService;
  let uploadService: DocumentUploadService;

  let orgAId = '';
  let orgBId = '';
  let tokenA = '';
  let tokenB = '';

  const pdfPayload = Buffer.from(
    '%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n',
  );
  const pdfSha = createHash('sha256').update(pdfPayload).digest('hex');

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
    cleanupService = app.get(UploadCleanupService);
    quotaService = app.get(StorageQuotaService);
    reconciliationService = app.get(StorageReconciliationService);
    storageService = app.get(DocumentStorageService);
    uploadService = app.get(DocumentUploadService);

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `up-owner-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'UpA',
        organizationName: `Upload Shop A ${suffix}`,
        branchName: 'Up A HQ',
      })
      .expect(201);
    const regABody = regA.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenA = regABody.data?.accessToken ?? regABody.accessToken ?? '';
    orgAId =
      regABody.data?.context?.organizationId ??
      regABody.context?.organizationId ??
      '';

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `up-owner-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'UpB',
        organizationName: `Upload Shop B ${suffix}`,
        branchName: 'Up B HQ',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenB = regBBody.data?.accessToken ?? regBBody.accessToken ?? '';
    orgBId =
      regBBody.data?.context?.organizationId ??
      regBBody.context?.organizationId ??
      '';
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces idempotent session creation, streams valid PDF, commits quota, and keeps SCAN_NOT_CONFIGURED', async () => {
    const idempKey = `idem-${Date.now()}`;
    const sessionRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Refraction Report',
        categoryCode: 'CLINICAL_REPORT',
        documentType: 'REFRACTION',
        originalFileName: 'report.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfPayload.length,
        expectedSha256: pdfSha,
        idempotencyKey: idempKey,
      })
      .expect(201);

    const sessionId = (sessionRes.body as { id: string }).id;
    expect(sessionId).toBeTruthy();

    // Same idempotency key + same payload returns same session
    const replayRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Refraction Report',
        categoryCode: 'CLINICAL_REPORT',
        documentType: 'REFRACTION',
        originalFileName: 'report.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfPayload.length,
        expectedSha256: pdfSha,
        idempotencyKey: idempKey,
      })
      .expect(201);
    expect((replayRes.body as { id: string }).id).toBe(sessionId);

    // Same idempotency key + different payload is rejected (409)
    await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Different Report',
        categoryCode: 'CLINICAL_REPORT',
        documentType: 'REFRACTION',
        originalFileName: 'other.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfPayload.length,
        idempotencyKey: idempKey,
      })
      .expect(409);

    // Cross-tenant session access is rejected (404)
    await request(httpServer)
      .get(`/api/v1/documents/upload-sessions/${sessionId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Stream valid PDF bytes
    const uploadRes = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfPayload)
      .expect(201);

    const uploadBody = uploadRes.body as {
      documentId: string;
      status: string;
      scanStatus: string;
      integrityStatus: string;
      checksumSha256: string;
      fileSizeBytes: number;
    };
    expect(uploadBody.documentId).toBeTruthy();
    expect(uploadBody.status).toBe('SCAN_NOT_CONFIGURED');
    expect(uploadBody.scanStatus).toBe('SCAN_NOT_CONFIGURED');
    expect(uploadBody.integrityStatus).toBe('VERIFIED');
    expect(uploadBody.checksumSha256).toBe(pdfSha);
    expect(uploadBody.fileSizeBytes).toBe(pdfPayload.length);

    // Duplicate finalization on completed session is rejected (409)
    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfPayload)
      .expect(409);

    const usage = await prisma.documentStorageUsage.findUnique({
      where: { organizationId: orgAId },
    });
    expect(usage?.usedBytes).toBe(BigInt(pdfPayload.length));
    expect(usage?.reservedBytes).toBe(BigInt(0));
    expect(usage?.fileCount).toBe(1);
  });

  it('rejects spoofed PDF signature, cleans up partial object, and releases quota reservation', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Spoofed File',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'spoof.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 128,
      })
      .expect(201);

    const sessionId = (sRes.body as { id: string }).id;

    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(Buffer.from('<html><script>alert(1)</script></html>'))
      .expect(400);

    const usage = await prisma.documentStorageUsage.findUnique({
      where: { organizationId: orgAId },
    });
    expect(usage?.reservedBytes).toBe(BigInt(0));
  });

  it('rejects checksum mismatch and releases reservation', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Checksum Test',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'check.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfPayload.length,
        expectedSha256: 'f'.repeat(64),
      })
      .expect(201);

    const sessionId = (sRes.body as { id: string }).id;

    const checksumErrRes = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfPayload)
      .expect(400);

    expect((checksumErrRes.body as { code?: string }).code).toBe(
      'CHECKSUM_MISMATCH',
    );

    const sessionAfter = await prisma.documentUploadSession.findUnique({
      where: { id: sessionId },
    });
    expect(sessionAfter?.status).toBe('FAILED');

    const usage = await prisma.documentStorageUsage.findUnique({
      where: { organizationId: orgAId },
    });
    expect(usage?.reservedBytes).toBe(BigInt(0));
  });

  it('supports cancellation and expired session cleanup without touching committed documents', async () => {
    const cancelRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Cancelled Upload',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'cancel.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 512,
      })
      .expect(201);

    const cancelId = (cancelRes.body as { id: string }).id;
    const cancelled = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${cancelId}/cancel`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(201);
    expect((cancelled.body as { status: string }).status).toBe('CANCELLED');

    const expRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Expired Upload',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'expired.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 1024,
      })
      .expect(201);
    const expId = (expRes.body as { id: string }).id;

    await prisma.documentUploadSession.update({
      where: { id: expId },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const cleanupRes = await cleanupService.cleanupExpiredSessions({
      organizationId: orgBId,
    });
    expect(cleanupRes.cleanedCount).toBe(1);
    expect(cleanupRes.releasedBytes).toBe(1024);

    const usageB = await prisma.documentStorageUsage.findUnique({
      where: { organizationId: orgBId },
    });
    expect(usageB?.reservedBytes).toBe(BigInt(0));
  });

  it('enforces atomic concurrent quota reservations, plan-version limits, null safety cap, and idempotent release', async () => {
    const nullQuota = await quotaService.resolveEffectiveQuota(orgBId);
    expect(nullQuota.isUnlimited).toBe(false);
    expect(nullQuota.source).toBe('PLATFORM_SAFETY_CAP');

    const planCode = `QUOTA_1MB_${Date.now().toString(36)}`;
    const plan = await prisma.subscriptionPlan.create({
      data: {
        code: planCode,
        name: '1 MB Quota Plan',
        maxStorageMb: 1,
        monthlyPrice: 100,
        annualPrice: 1000,
      },
    });
    const planVersion = await prisma.subscriptionPlanVersion.create({
      data: {
        planId: plan.id,
        versionNumber: 1,
        name: '1 MB Quota Plan v1',
        monthlyPrice: 100,
        annualPrice: 1000,
        maxStorageMb: 1,
      },
    });
    await prisma.subscription.upsert({
      where: { organizationId: orgBId },
      create: {
        organizationId: orgBId,
        planId: plan.id,
        planVersionId: planVersion.id,
        status: 'ACTIVE',
      },
      update: {
        planId: plan.id,
        planVersionId: planVersion.id,
        status: 'ACTIVE',
      },
    });

    const resolved = await quotaService.resolveEffectiveQuota(orgBId);
    expect(resolved.source).toBe('PLAN_VERSION');
    expect(resolved.maxBytes).toBe(BigInt(1024 * 1024));

    const chunkBytes = 400 * 1024; // 400 KiB -> max 2 fit in 1 MiB (800 KiB <= 1024 KiB)
    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        quotaService.reserveStorage(orgBId, chunkBytes),
      ),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(2);
    expect(rejected).toHaveLength(3);

    const usageAfter = await prisma.documentStorageUsage.findUnique({
      where: { organizationId: orgBId },
    });
    expect(usageAfter?.reservedBytes).toBe(BigInt(2 * chunkBytes));

    // Double release must remain idempotent and never go negative
    await quotaService.releaseReservation(orgBId, BigInt(2 * chunkBytes));
    await quotaService.releaseReservation(orgBId, BigInt(2 * chunkBytes));

    const usageReleased = await prisma.documentStorageUsage.findUnique({
      where: { organizationId: orgBId },
    });
    expect(usageReleased?.reservedBytes).toBe(BigInt(0));
  });

  it('validates real DOCX/XLSX ZIP structure and rejects arbitrary ZIP renamed to DOCX', async () => {
    const docxZip = buildSyntheticZip([
      { name: '[Content_Types].xml' },
      { name: 'word/document.xml' },
    ]);
    const sDocx = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Valid DOCX',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'REPORT',
        originalFileName: 'valid.docx',
        declaredMimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        declaredSizeBytes: docxZip.length,
      })
      .expect(201);
    await request(httpServer)
      .post(
        `/api/v1/documents/upload-sessions/${(sDocx.body as { id: string }).id}/upload`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      )
      .send(docxZip)
      .expect(201);

    const fakeZip = buildSyntheticZip([{ name: 'plain.txt' }]);
    const sFake = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Fake DOCX',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'REPORT',
        originalFileName: 'fake.docx',
        declaredMimeType:
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        declaredSizeBytes: fakeZip.length,
      })
      .expect(201);
    await request(httpServer)
      .post(
        `/api/v1/documents/upload-sessions/${(sFake.body as { id: string }).id}/upload`,
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .set(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      )
      .send(fakeZip)
      .expect(400);
  });

  it('handles concurrent idempotent session creation and protects active upload leases from cleanup', async () => {
    const idem = `concurrent-idem-${Date.now()}`;
    const payload = {
      title: 'Concurrent Session',
      categoryCode: 'GENERAL_DOCUMENT',
      documentType: 'OTHER',
      originalFileName: 'concurrent.pdf',
      declaredMimeType: 'application/pdf',
      declaredSizeBytes: 256,
      visibility: 'PRIVATE',
      description: 'Lease & idempotency test',
      idempotencyKey: idem,
    };

    const [r1, r2] = await Promise.all([
      request(httpServer)
        .post('/api/v1/documents/upload-sessions')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(payload),
      request(httpServer)
        .post('/api/v1/documents/upload-sessions')
        .set('Authorization', `Bearer ${tokenA}`)
        .send(payload),
    ]);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    const sid = (r1.body as { id: string }).id;
    expect((r2.body as { id: string }).id).toBe(sid);

    // Changing visibility with the same idempotency key must return 409 Conflict
    await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ ...payload, visibility: 'ORGANIZATION' })
      .expect(409);

    // Simulate active UPLOADING lease past original expiresAt: cleanup must NOT expire it
    await prisma.documentUploadSession.update({
      where: { id: sid },
      data: {
        status: 'UPLOADING',
        leaseOwnerToken: 'active-worker-1',
        expiresAt: new Date(Date.now() - 60_000),
        leaseExpiresAt: new Date(Date.now() + 120_000),
      },
    });

    // Cancellation during active lease must be rejected (409)
    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sid}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(409);

    const activeCleanup = await cleanupService.cleanupExpiredSessions({
      organizationId: orgAId,
    });
    expect(activeCleanup.cleanedCount).toBe(0);

    // Once lease expires, cleanup recovers the stale session
    await prisma.documentUploadSession.update({
      where: { id: sid },
      data: { leaseExpiresAt: new Date(Date.now() - 5_000) },
    });
    const staleCleanup = await cleanupService.cleanupExpiredSessions({
      organizationId: orgAId,
    });
    expect(staleCleanup.cleanedCount).toBe(1);
  });

  it('detects and reconciles orphan objects in dry-run and delete modes while preserving committed docs', async () => {
    const orphanKey = storageService.generateKey({
      organizationId: orgBId,
      extension: 'pdf',
    });
    await storageService.putObject({
      key: orphanKey,
      body: pdfPayload,
      contentType: 'application/pdf',
    });

    const dryRun = await reconciliationService.reconcileOrganizationStorage({
      organizationId: orgBId,
      dryRun: true,
      gracePeriodMs: -1000, // immediately eligible for test
    });
    expect(dryRun.orphanKeys).toContain(orphanKey);
    expect(dryRun.deletedKeys).toHaveLength(0);
    expect(await storageService.objectExists(orphanKey)).toBe(true);

    const actualRun = await reconciliationService.reconcileOrganizationStorage({
      organizationId: orgBId,
      dryRun: false,
      gracePeriodMs: -1000,
    });
    expect(actualRun.deletedKeys).toContain(orphanKey);
    expect(await storageService.objectExists(orphanKey)).toBe(false);
  });

  it('isolates physical storage per attempt so stale Worker A cannot delete reclaimed Worker B object (Scenario A)', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Stale Worker Isolation',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'isolation.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 512,
      })
      .expect(201);
    const sid = (sRes.body as { id: string }).id;
    const sess = await prisma.documentUploadSession.findUnique({
      where: { id: sid },
    });
    const userAId = sess!.createdById!;

    // Worker A starts streaming via PassThrough
    const streamA = new PassThrough();
    const uploadAPromise = uploadService.uploadToSession({
      organizationId: orgAId,
      branchId: sess!.branchId,
      actorUserId: userAId,
      sessionId: sid,
      stream: streamA,
    });
    streamA.write(pdfPayload.subarray(0, 12));

    // Wait briefly for Worker A's claim & attempt row to be persisted
    let attemptAKey = '';
    for (let i = 0; i < 20; i += 1) {
      const a = await prisma.documentUploadAttempt.findFirst({
        where: { uploadSessionId: sid, status: 'ACTIVE' },
      });
      if (a) {
        attemptAKey = a.storageKey;
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(attemptAKey).toBeTruthy();

    // Expire Worker A's lease and let Worker B reclaim & complete
    await prisma.documentUploadSession.update({
      where: { id: sid },
      data: { leaseExpiresAt: new Date(Date.now() - 5_000) },
    });

    const uploadB = await uploadService.uploadToSession({
      organizationId: orgAId,
      branchId: sess!.branchId,
      actorUserId: userAId,
      sessionId: sid,
      stream: PassThrough.from([pdfPayload]),
    });
    expect(uploadB.documentId).toBeTruthy();

    const docB = await prisma.document.findUnique({
      where: { id: uploadB.documentId },
    });
    expect(docB?.storageKey).not.toBe(attemptAKey);
    expect(await storageService.objectExists(docB!.storageKey)).toBe(true);

    // Worker A finishes with an error -> must NOT delete Worker B's committed object
    streamA.destroy(new Error('Simulated Worker A failure'));
    await expect(uploadAPromise).rejects.toThrow();

    expect(await storageService.objectExists(docB!.storageKey)).toBe(true);
    expect(await storageService.objectExists(attemptAKey)).toBe(false);
  });

  it('aborts stream immediately when lease renewal fails and enforces single quota commit/release (Scenarios B & C)', async () => {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Lease Renewal Abort',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'lease-abort.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 512,
      })
      .expect(201);
    const sid = (sRes.body as { id: string }).id;
    const sess = await prisma.documentUploadSession.findUnique({
      where: { id: sid },
    });
    const userAId = sess!.createdById!;

    const stream = new PassThrough();
    const uploadPromise = uploadService.uploadToSession({
      organizationId: orgAId,
      branchId: sess!.branchId,
      actorUserId: userAId,
      sessionId: sid,
      stream,
      leaseRenewalIntervalMs: 1,
    });

    // Wait for lease claim, then steal leaseOwnerToken in DB before sending next chunk
    let attemptKey = '';
    for (let i = 0; i < 20; i += 1) {
      const a = await prisma.documentUploadAttempt.findFirst({
        where: { uploadSessionId: sid, status: 'ACTIVE' },
      });
      if (a) {
        attemptKey = a.storageKey;
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(attemptKey).toBeTruthy();

    await prisma.documentUploadSession.update({
      where: { id: sid },
      data: { leaseOwnerToken: 'stolen-by-other-worker' },
    });

    stream.write(pdfPayload);
    await expect(uploadPromise).rejects.toThrow(/lease/i);
    expect(await storageService.objectExists(attemptKey)).toBe(false);

    // Concurrent quota commit idempotency check
    const s2Res = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Quota Double Commit Check',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'quota-commit.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfPayload.length,
      })
      .expect(201);
    const s2Id = (s2Res.body as { id: string }).id;

    const up2 = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${s2Id}/upload`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfPayload)
      .expect(201);
    expect((up2.body as { documentId: string }).documentId).toBeTruthy();

    const [c1, c2] = await Promise.all([
      quotaService.commitStorageForSession(
        orgBId,
        s2Id,
        BigInt(pdfPayload.length),
      ),
      quotaService.commitStorageForSession(
        orgBId,
        s2Id,
        BigInt(pdfPayload.length),
      ),
    ]);
    // Already committed during upload -> both concurrent retries must return false
    expect(c1).toBe(false);
    expect(c2).toBe(false);

    // Reconciliation must preserve committed doc
    const rec = await reconciliationService.reconcileOrganizationStorage({
      organizationId: orgBId,
      dryRun: false,
      gracePeriodMs: -1000,
    });
    expect(rec.deletedKeys).toHaveLength(0);
  });

  it('enforces Content-Length integrity against session limits, short/oversized streams, and interrupted streams (Phase 6.4.4.2.5.1)', async () => {
    // 1. Conflicting Content-Length > session.reservedBytes is rejected before commit
    const s1 = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Conflict Length Test',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'conflict.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfPayload.length,
      })
      .expect(201);
    const s1Id = (s1.body as { id: string }).id;
    const s1Row = await prisma.documentUploadSession.findUnique({
      where: { id: s1Id },
    });

    await expect(
      uploadService.uploadToSession({
        organizationId: orgBId,
        branchId: s1Row!.branchId,
        actorUserId: s1Row!.createdById!,
        sessionId: s1Id,
        stream: PassThrough.from([pdfPayload]),
        contentLength: pdfPayload.length + 10,
      }),
    ).rejects.toThrow(/exceeds reserved/i);

    // Invalid Content-Length header over HTTP is rejected
    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${s1Id}/upload`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('Content-Type', 'application/pdf')
      .set('Content-Length', 'not-a-number')
      .send(pdfPayload)
      .expect(400);

    // 2. Short stream vs declared Content-Length fails & releases quota
    const s2 = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Short Stream Test',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'short.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 256,
      })
      .expect(201);
    const s2Id = (s2.body as { id: string }).id;
    const s2Row = await prisma.documentUploadSession.findUnique({
      where: { id: s2Id },
    });

    await expect(
      uploadService.uploadToSession({
        organizationId: orgBId,
        branchId: s2Row!.branchId,
        actorUserId: s2Row!.createdById!,
        sessionId: s2Id,
        stream: PassThrough.from([pdfPayload]),
        contentLength: pdfPayload.length + 20,
      }),
    ).rejects.toThrow(/does not match declared Content-Length/i);

    const s2After = await prisma.documentUploadSession.findUnique({
      where: { id: s2Id },
    });
    expect(s2After?.status).toBe('FAILED');
    expect(s2After?.quotaReleased).toBe(true);

    // 3. Oversized stream vs declared Content-Length fails & releases quota
    const s3 = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Oversized Stream Test',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'oversized.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 256,
      })
      .expect(201);
    const s3Id = (s3.body as { id: string }).id;
    const s3Row = await prisma.documentUploadSession.findUnique({
      where: { id: s3Id },
    });

    await expect(
      uploadService.uploadToSession({
        organizationId: orgBId,
        branchId: s3Row!.branchId,
        actorUserId: s3Row!.createdById!,
        sessionId: s3Id,
        stream: PassThrough.from([pdfPayload]),
        contentLength: 8,
      }),
    ).rejects.toThrow(/exceeds declared Content-Length/i);

    const s3After = await prisma.documentUploadSession.findUnique({
      where: { id: s3Id },
    });
    expect(s3After?.status).toBe('FAILED');
    expect(s3After?.quotaReleased).toBe(true);

    // 4. Interrupted stream enters uncertain-I/O recovery state (UNCERTAIN_LATE_WRITE)
    const s4 = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Interrupted Stream Test',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'interrupted.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 256,
      })
      .expect(201);
    const s4Id = (s4.body as { id: string }).id;
    const s4Row = await prisma.documentUploadSession.findUnique({
      where: { id: s4Id },
    });

    const interruptedStream = new PassThrough();
    interruptedStream.write(pdfPayload.subarray(0, 10));
    const uploadPromise = uploadService.uploadToSession({
      organizationId: orgBId,
      branchId: s4Row!.branchId,
      actorUserId: s4Row!.createdById!,
      sessionId: s4Id,
      stream: interruptedStream,
      contentLength: pdfPayload.length,
    });
    setTimeout(() => {
      interruptedStream.destroy(new Error('Simulated network drop'));
    }, 50);

    await expect(uploadPromise).rejects.toThrow();

    const s4After = await prisma.documentUploadSession.findUnique({
      where: { id: s4Id },
    });
    expect(s4After?.status).toBe('FAILED');
    expect(s4After?.quotaReleased).toBe(true);
    expect(s4After?.documentId).toBeNull();

    const s4Attempt = await prisma.documentUploadAttempt.findFirst({
      where: { uploadSessionId: s4Id },
    });
    expect(s4Attempt?.status).toBe('FAILED');
    expect(s4Attempt?.ioOutcome).toBe('PROVIDER_CONFIRMED_FAILURE');
    expect(s4Attempt?.cleanupState).toBe('CLEANED');

    // 5. Invalid/negative/fractional/unsafe-integer Content-Length rejected at service level
    for (const badLen of [-1, 12.5, Number.MAX_SAFE_INTEGER + 1]) {
      await expect(
        uploadService.uploadToSession({
          organizationId: orgBId,
          branchId: s1Row!.branchId,
          actorUserId: s1Row!.createdById!,
          sessionId: s1Id,
          stream: PassThrough.from([pdfPayload]),
          contentLength: badLen,
        }),
      ).rejects.toThrow(/Invalid upload Content-Length/i);
    }

    // 6. Stream error before storage write begins is captured cleanly & releases quota
    const s5 = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        title: 'Early Stream Error Test',
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: 'early-err.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 256,
      })
      .expect(201);
    const s5Id = (s5.body as { id: string }).id;
    const s5Row = await prisma.documentUploadSession.findUnique({
      where: { id: s5Id },
    });

    const earlyErrStream = new PassThrough();
    setImmediate(() => {
      earlyErrStream.destroy(new Error('Early stream failure before storage'));
    });

    await expect(
      uploadService.uploadToSession({
        organizationId: orgBId,
        branchId: s5Row!.branchId,
        actorUserId: s5Row!.createdById!,
        sessionId: s5Id,
        stream: earlyErrStream,
        contentLength: pdfPayload.length,
      }),
    ).rejects.toThrow(/Early stream failure before storage/i);

    const s5After = await prisma.documentUploadSession.findUnique({
      where: { id: s5Id },
    });
    expect(s5After?.status).toBe('FAILED');
    expect(s5After?.quotaReleased).toBe(true);
    expect(s5After?.documentId).toBeNull();
  }, 20000);
});
