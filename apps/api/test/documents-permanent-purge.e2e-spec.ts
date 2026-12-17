import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { PurgeTaskService } from '../src/modules/documents/purge/purge-task.service';
import { ReconciliationQuotaService } from '../src/modules/documents/reconciliation/reconciliation-quota.service';
import { StorageConfigService } from '../src/modules/documents/storage/storage-config.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.5.2.7 — Complete Permanent Purge, Recovery & Tombstone (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let purgeTaskService: PurgeTaskService;
  let storageService: DocumentStorageService;
  let storageConfig: StorageConfigService;
  let reconciliationQuota: ReconciliationQuotaService;

  let orgAId = '';
  let orgBId = '';
  let branchAId = '';
  let tokenA = '';
  let tokenB = '';
  let approverTokenA = '';
  let ownerUserAId = '';
  let policyId = '';

  const pdfBytes = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF',
  );

  async function inviteApprover(
    email: string,
    roleCode: string,
  ): Promise<string> {
    const role = await prisma.role.create({
      data: {
        organizationId: orgAId,
        code: roleCode,
        name: roleCode,
        scope: 'ORGANIZATION',
      },
    });
    await prisma.rolePermission.createMany({
      data: [
        OPTICA_PERMISSIONS.DOCUMENTS_VIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_APPROVE,
        OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_REJECT,
      ].map((permissionKey) => ({ roleId: role.id, permissionKey })),
    });
    const invRes = await request(httpServer)
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-organization-id', orgAId)
      .send({ email, roleId: role.id, branchIds: [branchAId] })
      .expect(201);
    const invToken =
      (invRes.body as { data?: { token?: string }; token?: string }).data
        ?.token ??
      (invRes.body as { token?: string }).token ??
      '';
    const accRes = await request(httpServer)
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invToken,
        firstName: 'Approver',
        lastName: 'User',
        password: 'ApproverPass#2026Secure',
      })
      .expect(200);
    const tok =
      (accRes.body as { data?: { accessToken?: string }; accessToken?: string })
        .data?.accessToken ??
      (accRes.body as { accessToken?: string }).accessToken ??
      '';
    if (tok) return tok;
    const loginRes = await request(httpServer)
      .post('/api/v1/auth/login')
      .send({ email, password: 'ApproverPass#2026Secure' })
      .expect(200);
    return (
      (
        loginRes.body as {
          data?: { accessToken?: string };
          accessToken?: string;
        }
      ).data?.accessToken ??
      (loginRes.body as { accessToken?: string }).accessToken ??
      ''
    );
  }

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
    purgeTaskService = app.get(PurgeTaskService);
    storageService = app.get(DocumentStorageService);
    storageConfig = app.get(StorageConfigService);
    reconciliationQuota = app.get(ReconciliationQuotaService);

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `pp-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'PPA',
        organizationName: `PP Org A ${suffix}`,
        branchName: 'HQ A',
      })
      .expect(201);
    const bodyA = regA.body as {
      data?: {
        accessToken: string;
        user?: { id: string };
        context?: { organizationId: string };
      };
      accessToken?: string;
      user?: { id: string };
      context?: { organizationId: string };
    };
    tokenA = bodyA.data?.accessToken ?? bodyA.accessToken ?? '';
    orgAId =
      bodyA.data?.context?.organizationId ??
      bodyA.context?.organizationId ??
      '';
    ownerUserAId =
      bodyA.data?.user?.id ??
      bodyA.user?.id ??
      (
        await prisma.user.findFirstOrThrow({
          where: { email: `pp-a-${suffix}@optica.in` },
        })
      ).id;
    branchAId = (
      await prisma.branch.findFirstOrThrow({
        where: { organizationId: orgAId },
      })
    ).id;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `pp-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'PPB',
        organizationName: `PP Org B ${suffix}`,
        branchName: 'HQ B',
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

    approverTokenA = await inviteApprover(
      `pp-approver-${suffix}@optica.in`,
      `PP_APP_${suffix}`,
    );

    const policy = await prisma.documentRetentionPolicy.create({
      data: {
        organization: { connect: { id: orgAId } },
        policyCode: `PP_POLICY_${suffix}`,
        name: 'Permanent Purge E2E Policy',
        version: 1,
        isActive: true,
        categoryCode: 'GENERAL_DOCUMENT',
        retentionDays: 30,
        anchorType: 'UPLOAD_DATE',
        requiresLegalReview: true,
        createdById: ownerUserAId,
      },
    });
    policyId = policy.id;
  }, 30000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function createEligibleDeletedDoc(label: string) {
    const sRes = await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: label,
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'OTHER',
        originalFileName: `${label}.pdf`,
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes.length,
      })
      .expect(201);
    const sessionId =
      (sRes.body as { data?: { id: string }; id?: string }).data?.id ??
      (sRes.body as { id?: string }).id!;

    const uRes = await request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sessionId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .set('Content-Type', 'application/pdf')
      .send(pdfBytes)
      .expect(201);
    const docId =
      (uRes.body as { data?: { documentId?: string }; documentId?: string })
        .data?.documentId ?? (uRes.body as { documentId?: string }).documentId!;

    const past = new Date(Date.now() - 86_400_000 * 10);
    await prisma.document.update({
      where: { id: docId },
      data: {
        status: 'DELETED',
        deletedAt: past,
        deletedById: ownerUserAId,
        retentionStatus: 'ASSIGNED',
        retentionPolicyId: policyId,
        retentionPolicyVersion: 1,
        retentionUntil: past,
        retentionLockedMinimumUntil: past,
      },
    });
    return docId;
  }

  async function createAndApproveRequest(docId: string): Promise<string> {
    const cRes = await request(httpServer)
      .post(`/api/v1/documents/${docId}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'E2E purge approval' })
      .expect(201);
    const reqId =
      (cRes.body as { data?: { id: string } }).data?.id ??
      (cRes.body as { id: string }).id;

    await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${approverTokenA}`)
      .send({ reason: 'Second person approved' })
      .expect(201);
    return reqId;
  }

  it('keeps purge execution disabled by default on StorageConfigService and API execute endpoint', async () => {
    expect(storageConfig.isPurgeExecutionEnabled()).toBe(false);
    expect(storageConfig.isPurgeSchedulerEnabled()).toBe(false);

    const docId = await createEligibleDeletedDoc('disabled-default');
    const reqId = await createAndApproveRequest(docId);
    const task = await purgeTaskService.createTaskForApprovedRequest(
      orgAId,
      reqId,
      { gracePeriodMs: 0 },
    );

    const execRes = await request(httpServer)
      .post(`/api/v1/documents/purge-tasks/${task.id}/execute`)
      .set('Authorization', `Bearer ${approverTokenA}`)
      .expect(201);
    const body =
      (execRes.body as { data?: { executed: boolean } }).data ??
      (execRes.body as { executed: boolean });
    expect(body.executed).toBe(false);
  });

  it('completes full permanent purge, deletes physical object, preserves tombstone & audit, and reconciles quota', async () => {
    const docId = await createEligibleDeletedDoc('full-purge');
    const versionsBefore = await prisma.documentVersion.findMany({
      where: { documentId: docId },
    });
    const storageKey = versionsBefore[0].storageKey;
    expect((await storageService.headObject(storageKey)).exists).toBe(true);

    const usageBefore = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgAId },
    });

    const reqId = await createAndApproveRequest(docId);
    const task = await purgeTaskService.createTaskForApprovedRequest(
      orgAId,
      reqId,
      { gracePeriodMs: 0 },
    );

    const claimed = await purgeTaskService.claimTaskById(
      task.id,
      'e2e-worker-1',
    );
    expect(claimed).toBeTruthy();

    const outcome = await purgeTaskService.executeClaimedTask(
      claimed!.id,
      claimed!.claimToken,
    );
    expect(outcome).toBe('COMPLETED');

    // Physical object deleted
    expect((await storageService.headObject(storageKey)).exists).toBe(false);

    // Document retained as PURGED tombstone with scrubbed PII
    const docAfter = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(docAfter.status).toBe('PURGED');
    expect(docAfter.purgedAt).toBeTruthy();
    expect(docAfter.purgedByTaskId).toBe(task.id);
    expect(docAfter.originalFileName).toBe('PURGED');

    // Version retained as purged marker
    const verAfter = await prisma.documentVersion.findUniqueOrThrow({
      where: { id: versionsBefore[0].id },
    });
    expect(verAfter.purgedAt).toBeTruthy();
    expect(verAfter.purgeOutcome).toBe('DELETED');

    // Quota decremented once and ReconciliationQuotaService agrees
    const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgAId },
    });
    expect(usageAfter.usedBytes).toBe(
      usageBefore.usedBytes - BigInt(versionsBefore[0].fileSizeBytes),
    );
    expect(usageAfter.fileCount).toBe(usageBefore.fileCount - 1);

    const cmp =
      await reconciliationQuota.compareOrganizationQuotaBigInt(orgAId);
    expect(cmp.hasDrift).toBe(false);

    // Cross-tenant task access denied
    await request(httpServer)
      .get(`/api/v1/documents/purge-tasks/${task.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-organization-id', orgBId)
      .expect(404);

    // Staff retrieval blocked on PURGED document
    await request(httpServer)
      .get(`/api/v1/documents/${docId}/download`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
  });

  it('safely returns document to DELETED when approved request is cancelled before physical deletion', async () => {
    const docId = await createEligibleDeletedDoc('cancel-approved');
    const reqId = await createAndApproveRequest(docId);
    await purgeTaskService.createTaskForApprovedRequest(orgAId, reqId, {
      gracePeriodMs: 60_000,
    });

    const cancelRes = await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${reqId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Business decided to retain' })
      .expect(201);
    const body =
      (cancelRes.body as { data?: { status: string } }).data ??
      (cancelRes.body as { status: string });
    expect(body.status).toBe('CANCELLED');

    const doc = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(doc.status).toBe('DELETED');

    const task = await prisma.documentPurgeTask.findUniqueOrThrow({
      where: { purgeRequestId: reqId },
    });
    expect(task.status).toBe('CANCELLED');
  });

  it('protects shared storage keys without deleting live objects required by another document', async () => {
    const doc1 = await createEligibleDeletedDoc('shared-1');
    const doc2 = await createEligibleDeletedDoc('shared-2');

    const v1 = await prisma.documentVersion.findFirstOrThrow({
      where: { documentId: doc1 },
    });
    // Point doc2's version to doc1's physical storageKey to simulate deduplicated/shared key
    await prisma.documentVersion.updateMany({
      where: { documentId: doc2 },
      data: { storageKey: v1.storageKey },
    });

    const reqId = await createAndApproveRequest(doc1);
    const task = await purgeTaskService.createTaskForApprovedRequest(
      orgAId,
      reqId,
      { gracePeriodMs: 0 },
    );
    const claimed = await purgeTaskService.claimTaskById(
      task.id,
      'shared-worker',
    );
    const outcome = await purgeTaskService.executeClaimedTask(
      claimed!.id,
      claimed!.claimToken,
    );
    expect(outcome).toBe('COMPLETED');

    // Physical object MUST still exist because doc2 references it!
    expect((await storageService.headObject(v1.storageKey)).exists).toBe(true);

    const tv = await prisma.documentPurgeTaskVersion.findFirstOrThrow({
      where: { purgeTaskId: task.id },
    });
    expect(tv.outcome).toBe('SKIPPED_SHARED_REFERENCE');
    expect(tv.sharedReferenceDetected).toBe(true);
  });

  it('handles missing physical objects idempotently and prevents stale/concurrent workers from double-releasing quota', async () => {
    const docId = await createEligibleDeletedDoc('missing-and-concurrent');
    const v = await prisma.documentVersion.findFirstOrThrow({
      where: { documentId: docId },
    });
    // Delete object manually before worker runs
    await storageService.deleteObject(v.storageKey);

    const reqId = await createAndApproveRequest(docId);
    const task = await purgeTaskService.createTaskForApprovedRequest(
      orgAId,
      reqId,
      { gracePeriodMs: 0 },
    );

    // Concurrent claim race: two workers attempt to claim the exact same task simultaneously
    const [c1, c2] = await Promise.all([
      purgeTaskService.claimTaskById(task.id, 'worker-a'),
      purgeTaskService.claimTaskById(task.id, 'worker-b'),
    ]);
    const claims = [c1, c2].filter(
      (c): c is NonNullable<typeof c> => c !== null,
    );
    expect(claims.length).toBe(1);

    // Stale worker with wrong claimToken gets LEASE_LOST
    const staleOutcome = await purgeTaskService.executeClaimedTask(
      task.id,
      randomUUID(),
    );
    expect(staleOutcome).toBe('LEASE_LOST');

    const winnerOutcome = await purgeTaskService.executeClaimedTask(
      claims[0].id,
      claims[0].claimToken,
    );
    expect(winnerOutcome).toBe('COMPLETED');

    const tv = await prisma.documentPurgeTaskVersion.findFirstOrThrow({
      where: { purgeTaskId: task.id },
    });
    expect(['DELETED', 'ALREADY_MISSING']).toContain(tv.outcome);
    expect(tv.providerVerifiedAbsent).toBe(true);
  });

  it('blocks purge execution when a legal hold is placed after approval and enforces DB-level immutability on document_access_logs', async () => {
    const docId = await createEligibleDeletedDoc('hold-and-audit-immut');
    const reqId = await createAndApproveRequest(docId);
    const task = await purgeTaskService.createTaskForApprovedRequest(
      orgAId,
      reqId,
      { gracePeriodMs: 0 },
    );

    await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'DOCUMENT',
        targetId: docId,
        reason: 'Post-approval legal hold',
      })
      .expect(201);

    const claimed = await purgeTaskService.claimTaskById(
      task.id,
      'hold-worker',
    );
    const outcome = await purgeTaskService.executeClaimedTask(
      claimed!.id,
      claimed!.claimToken,
    );
    expect(outcome).toBe('BLOCKED');

    const logRow = await prisma.documentAccessLog.findFirstOrThrow({
      where: { organizationId: orgAId, documentId: docId },
    });

    // Database-level immutability trigger rejects UPDATE and DELETE on document_access_logs
    await expect(
      prisma.$executeRaw`
        UPDATE document_access_logs SET reason = 'tampered' WHERE id = ${logRow.id}::uuid
      `,
    ).rejects.toThrow(/append-only/i);

    await expect(
      prisma.$executeRaw`
        DELETE FROM document_access_logs WHERE id = ${logRow.id}::uuid
      `,
    ).rejects.toThrow(/append-only/i);
  });
});
