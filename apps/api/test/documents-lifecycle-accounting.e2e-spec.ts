import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import { StorageQuotaService } from '../src/modules/documents/upload/storage-quota.service';
import { SubscriptionLimitsService } from '../src/modules/subscriptions/subscription-limits.service';

type HttpServer = Parameters<typeof request>[0];

describe('Lifecycle Accounting Alignment & Quota Writer Consistency (Module 19 Phase 6.4.2 E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let quotaService: StorageQuotaService;
  let reconciliationQuota: ReconciliationQuotaService;
  let subscriptionLimits: SubscriptionLimitsService;

  let orgId = '';
  let org2Id = '';
  let tenantToken = '';
  let superAdminToken = '';

  const pdfBytes1 = Buffer.from('%PDF-1.7\n<< /Phase642 1 >>\n%%EOF\n');
  const pdfSha1 = createHash('sha256').update(pdfBytes1).digest('hex');

  const pdfBytes2 = Buffer.from(
    '%PDF-1.7\n<< /Phase642 2 /ExtraPayload "version-two-larger" >>\n%%EOF\n',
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
    subscriptionLimits = app.get(SubscriptionLimitsService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p642-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P642',
        organizationName: `Optica P642 ${suffix}`,
        branchName: 'P642 HQ',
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
        email: `p642-org2-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner2',
        lastName: 'P642',
        organizationName: `Optica P642 Two ${suffix}`,
        branchName: 'P642 HQ2',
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
        email: `p642-sa-${suffix}@optica.in`,
        passwordHash: 'not-used',
        fullName: 'P642 Super Admin',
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
        email: `p642-sa-${suffix}@optica.in`,
        role: 'SUPER_ADMIN',
        sessionId: saSession.id,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
      },
      { secret: jwtSecret, expiresIn: '15m' },
    );

    const plan = await prisma.subscriptionPlan.create({
      data: {
        code: `P642_PLAN_${suffix.toUpperCase()}`,
        name: 'P642 Test Plan',
        monthlyPrice: 999,
        annualPrice: 9990,
        maxStorageMb: 50,
      },
    });
    await prisma.subscription.upsert({
      where: { organizationId: orgId },
      create: {
        organizationId: orgId,
        planId: plan.id,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        currentPeriodStart: new Date(),
        currentPeriodEnd: new Date(Date.now() + 30 * 86_400_000),
      },
      update: { planId: plan.id, status: 'ACTIVE' },
    });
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

  it('maintains zero-drift accounting across upload, idempotent session, cancel, version replace/restore, archive/restore, soft delete, and snapshots', async () => {
    // Seed a historical subscription snapshot to verify it is never mutated
    const sub = await prisma.subscription.findUniqueOrThrow({
      where: { organizationId: orgId },
    });
    const histSnap = await prisma.subscriptionUsageSnapshot.create({
      data: {
        subscriptionId: sub.id,
        organizationId: orgId,
        activeBranchesCount: 1,
        activeUsersCount: 1,
        monthlyInvoicesCount: 0,
        storageUsedMb: 77,
        capturedAt: new Date(Date.now() - 86_400_000),
      },
    });

    // 1. Create upload session + idempotent duplicate -> reservedBytes incremented once
    const idemKey = `idem-p642-${Date.now()}`;
    const sess1 = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Phase 6.4.2 Doc',
        originalFileName: 'p642-v1.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes1.length,
        expectedSha256: pdfSha1,
        idempotencyKey: idemKey,
      })
      .expect(201);
    const sessionId = (sess1.body as { id: string }).id;

    // Duplicate idempotent request
    const sess1Dup = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Phase 6.4.2 Doc',
        originalFileName: 'p642-v1.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes1.length,
        expectedSha256: pdfSha1,
        idempotencyKey: idemKey,
      })
      .expect(201);
    expect((sess1Dup.body as { id: string }).id).toBe(sessionId);

    let cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.reservedBytes).toBe(BigInt(pdfBytes1.length));

    // 2. Create second session and cancel it -> reservation released once, zero drift
    const sessCancel = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Cancel Me',
        originalFileName: 'cancel.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 512,
      })
      .expect(201);
    const cancelId = (sessCancel.body as { id: string }).id;
    await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${cancelId}/cancel`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .expect(201);

    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.reservedBytes).toBe(BigInt(pdfBytes1.length));

    // 3. Complete upload of v1 -> reservedBytes=0, usedBytes=v1, fileCount=1
    const uploadRes = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes1)
      .expect(201);
    const docId = (uploadRes.body as { documentId: string }).documentId;

    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.usedBytes).toBe(BigInt(pdfBytes1.length));
    expect(cmp.recorded.reservedBytes).toBe(BigInt(0));
    expect(cmp.recorded.fileCount).toBe(1);

    // 4. Upload v2 -> usedBytes = v1 + v2, fileCount still 1, historical v1 retained
    await request(httpServer)
      .post(
        `/api/v1/documents/${docId}/versions?fileName=p642-v2.pdf&mimeType=application/pdf&sizeBytes=${pdfBytes2.length}&expectedSha256=${pdfSha2}&changeReason=Update+to+v2`,
      )
      .set('Authorization', `Bearer ${tenantToken}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes2)
      .expect(201);

    cmp = await expectZeroDrift(orgId);
    const afterV2Bytes = BigInt(pdfBytes1.length + pdfBytes2.length);
    expect(cmp.recorded.usedBytes).toBe(afterV2Bytes);
    expect(cmp.recorded.fileCount).toBe(1);

    // 5. Restore v1 -> creates v3 (copy of v1), usedBytes = v1 + v2 + v1, fileCount still 1
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/versions/1/restore`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Restore v1' })
      .expect(201);

    const afterV3Bytes = BigInt(pdfBytes1.length * 2 + pdfBytes2.length);
    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.usedBytes).toBe(afterV3Bytes);
    expect(cmp.recorded.fileCount).toBe(1);

    // Repeated restore of current version (v3) is idempotent and does not double-count
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/versions/3/restore`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Idempotent current restore' })
      .expect(201);
    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.usedBytes).toBe(afterV3Bytes);

    // 6. Archive document -> archivedBytes = usedBytes (all 3 retained versions), idempotent repeat
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/archive`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Archive test' })
      .expect(201);
    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.archivedBytes).toBe(afterV3Bytes);
    expect(cmp.recorded.archivedBytes <= cmp.recorded.usedBytes).toBe(true);

    // Repeated archive is rejected/idempotent (no double-increment)
    const archRepeat = await request(httpServer)
      .post(`/api/v1/documents/${docId}/archive`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Archive repeat' });
    expect([201, 403, 409]).toContain(archRepeat.status);
    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.archivedBytes).toBe(afterV3Bytes);

    // 7. Restore from archive -> archivedBytes=0, idempotent repeat
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/restore`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Unarchive' })
      .expect(201);
    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.archivedBytes).toBe(BigInt(0));

    // Re-archive then assign expired retention and soft-delete -> usedBytes & fileCount preserved, archivedBytes drops to 0!
    await request(httpServer)
      .post(`/api/v1/documents/${docId}/archive`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Archive before delete' })
      .expect(201);
    await prisma.document.update({
      where: { id: docId },
      data: {
        retentionStatus: 'ASSIGNED',
        retentionUntil: new Date(Date.now() - 86_400_000),
      },
    });
    await request(httpServer)
      .delete(`/api/v1/documents/${docId}`)
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({ reason: 'Soft delete archived doc' })
      .expect(200);

    cmp = await expectZeroDrift(orgId);
    expect(cmp.recorded.usedBytes).toBe(afterV3Bytes);
    expect(cmp.recorded.archivedBytes).toBe(BigInt(0));
    expect(cmp.recorded.fileCount).toBe(1);

    // 8. Subscription snapshot integrity & live usage summary
    const histAfter = await prisma.subscriptionUsageSnapshot.findUniqueOrThrow({
      where: { id: histSnap.id },
    });
    expect(histAfter.storageUsedMb).toBe(77);

    const usageSummary = await subscriptionLimits.getUsageSummary(orgId);
    expect(usageSummary.usage.storageUsedMb).toBe(1);
  });

  it('serializes concurrent archive/restore/upload/quota-correction operations under shared lock without drift', async () => {
    // Upload a fresh doc in org2
    const sess = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tenantToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Concurrency Doc',
        originalFileName: 'conc.pdf',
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
    const docId = (up.body as { documentId: string }).documentId;

    // Concurrent double-archive + platform quota preview on orgId
    const [a1, a2, p1] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/${docId}/archive`)
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({ reason: 'Concurrent archive 1' }),
      request(httpServer)
        .post(`/api/v1/documents/${docId}/archive`)
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({ reason: 'Concurrent archive 2' }),
      request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/preview')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ organizationId: orgId }),
    ]);

    expect([201, 403, 409]).toContain(a1.status);
    expect([201, 403, 409]).toContain(a2.status);
    expect(p1.status).toBe(201);

    await expectZeroDrift(orgId);

    // Concurrent double-restore
    const [r1, r2] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/${docId}/restore`)
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({ reason: 'Concurrent restore 1' }),
      request(httpServer)
        .post(`/api/v1/documents/${docId}/restore`)
        .set('Authorization', `Bearer ${tenantToken}`)
        .send({ reason: 'Concurrent restore 2' }),
    ]);

    expect([201, 403, 409]).toContain(r1.status);
    expect([201, 403, 409]).toContain(r2.status);

    await expectZeroDrift(orgId);

    // Different organization (org2Id) operates independently
    await quotaService.reserveStorage(org2Id, 256);
    const cmp2 =
      await reconciliationQuota.compareOrganizationQuotaBigInt(org2Id);
    expect(cmp2.recorded.reservedBytes).toBe(BigInt(256));
  });
});
