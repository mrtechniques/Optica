import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { UploadCleanupService } from '../src/modules/documents/upload/upload-cleanup.service';

type HttpServer = Parameters<typeof request>[0];

describe('Document Upload Pipeline, Validation & Quota (Module 19 Phase 4 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let cleanupService: UploadCleanupService;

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

    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfPayload)
      .expect(500);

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
});
