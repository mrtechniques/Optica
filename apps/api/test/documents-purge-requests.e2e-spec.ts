import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { DocumentStorageService } from '../src/modules/documents/storage/storage.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.5.2.6 — Durable Deletion Requests & Two-Person Approval (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let storageService: DocumentStorageService;

  let orgAId = '';
  let orgBId = '';
  let branchAId = '';
  let tokenA = '';
  let tokenB = '';
  let approverTokenA = '';
  let viewOnlyTokenA = '';
  let legalReviewPolicyId = '';
  let ownerUserAId = '';

  const pdfBytes = Buffer.from(
    '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF',
  );

  async function inviteAndGetToken(
    email: string,
    roleCode: string,
    permissions: string[],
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
      data: permissions.map((permissionKey) => ({
        roleId: role.id,
        permissionKey,
      })),
    });
    const invRes = await request(httpServer)
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-organization-id', orgAId)
      .send({
        email,
        roleId: role.id,
        branchIds: [branchAId],
      })
      .expect(201);
    const invToken =
      (invRes.body as { data?: { token?: string }; token?: string }).data
        ?.token ??
      (invRes.body as { token?: string }).token ??
      '';
    const acceptRes = await request(httpServer)
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invToken,
        firstName: 'Staff',
        lastName: roleCode,
        password: 'StaffPass#2026Secure',
      })
      .expect(200);
    const tok =
      (
        acceptRes.body as {
          data?: { accessToken?: string };
          accessToken?: string;
        }
      ).data?.accessToken ??
      (acceptRes.body as { accessToken?: string }).accessToken ??
      '';
    if (tok) return tok;
    const loginRes = await request(httpServer)
      .post('/api/v1/auth/login')
      .send({ email, password: 'StaffPass#2026Secure' })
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
    storageService = app.get(DocumentStorageService);
    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `pr-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'PRA',
        organizationName: `PR Org A ${suffix}`,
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
          where: { email: `pr-a-${suffix}@optica.in` },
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
        email: `pr-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'PRB',
        organizationName: `PR Org B ${suffix}`,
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

    approverTokenA = await inviteAndGetToken(
      `pr-approver-${suffix}@optica.in`,
      `PR_APPROVER_${suffix}`,
      [
        OPTICA_PERMISSIONS.DOCUMENTS_VIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW,
        OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_APPROVE,
        OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_REJECT,
      ],
    );

    viewOnlyTokenA = await inviteAndGetToken(
      `pr-viewer-${suffix}@optica.in`,
      `PR_VIEWER_${suffix}`,
      [OPTICA_PERMISSIONS.DOCUMENTS_PURGE_REQUEST_VIEW],
    );

    const policy = await prisma.documentRetentionPolicy.create({
      data: {
        organization: { connect: { id: orgAId } },
        policyCode: `PR_LEGAL_REVIEW_${suffix}`,
        name: 'Purge Legal Review Test Policy',
        version: 1,
        isActive: true,
        categoryCode: 'GENERAL_DOCUMENT',
        retentionDays: 30,
        anchorType: 'UPLOAD_DATE',
        requiresLegalReview: true,
        createdById: ownerUserAId,
      },
    });
    legalReviewPolicyId = policy.id;
  }, 30000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  async function uploadDoc(label: string): Promise<string> {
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
    return docId;
  }

  async function makeSoftDeletedEligibleDoc(label: string): Promise<string> {
    const docId = await uploadDoc(label);
    const past = new Date(Date.now() - 86_400_000 * 10);
    await prisma.document.update({
      where: { id: docId },
      data: {
        status: 'DELETED',
        deletedAt: past,
        deletedById: ownerUserAId,
        retentionStatus: 'ASSIGNED',
        retentionPolicyId: legalReviewPolicyId,
        retentionPolicyVersion: 1,
        retentionUntil: past,
        retentionLockedMinimumUntil: past,
      },
    });
    return docId;
  }

  it('rejects purge request for active, unexpired retention, and legal-held documents', async () => {
    const activeDocId = await uploadDoc('active-doc');
    await request(httpServer)
      .post(`/api/v1/documents/${activeDocId}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Should fail because active' })
      .expect(409);

    const failLog = await prisma.documentAccessLog.findFirst({
      where: {
        organizationId: orgAId,
        documentId: activeDocId,
        action: 'PURGE_ELIGIBILITY_FAILED',
      },
    });
    expect(failLog).toBeTruthy();

    const unexpiredDocId = await makeSoftDeletedEligibleDoc('unexpired-doc');
    await prisma.document.update({
      where: { id: unexpiredDocId },
      data: { retentionUntil: new Date(Date.now() + 86_400_000 * 10) },
    });
    await request(httpServer)
      .post(`/api/v1/documents/${unexpiredDocId}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Unexpired retention' })
      .expect(409);

    const heldDocId = await makeSoftDeletedEligibleDoc('held-doc');
    await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'DOCUMENT',
        targetId: heldDocId,
        reason: 'Litigation hold blocks purge',
      })
      .expect(201);
    await request(httpServer)
      .post(`/api/v1/documents/${heldDocId}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Held doc attempt' })
      .expect(409);
  });

  it('enforces two-person separation, transitions document to DELETION_PENDING, and performs zero physical deletions', async () => {
    const docId = await makeSoftDeletedEligibleDoc('two-person-doc');
    const usageBefore = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgAId },
    });
    const versionsBefore = await prisma.documentVersion.findMany({
      where: { documentId: docId },
    });
    expect(versionsBefore.length).toBeGreaterThan(0);

    const createRes = await request(httpServer)
      .post(`/api/v1/documents/${docId}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Expired retention review' })
      .expect(201);
    const pr =
      (createRes.body as { data?: { id: string; status: string } }).data ??
      (createRes.body as { id: string; status: string });
    expect(pr.status).toBe('REQUESTED');

    // Requester cannot approve own request when requiresLegalReview=true
    await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${pr.id}/approve`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Self approval' })
      .expect(403);

    // View-only user cannot approve, but can list and view
    await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${pr.id}/approve`)
      .set('Authorization', `Bearer ${viewOnlyTokenA}`)
      .send({ reason: 'Unauthorized' })
      .expect(403);

    const listRes = await request(httpServer)
      .get('/api/v1/documents/purge-requests')
      .set('Authorization', `Bearer ${viewOnlyTokenA}`)
      .expect(200);
    const listData =
      (listRes.body as { data?: { items?: Array<{ id: string }> } }).data ??
      (listRes.body as { items?: Array<{ id: string }> });
    expect(listData.items?.some((x) => x.id === pr.id)).toBe(true);

    // Cross-tenant access denied
    await request(httpServer)
      .get(`/api/v1/documents/purge-requests/${pr.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-organization-id', orgBId)
      .expect(404);

    // Different authorized approver approves
    const approveRes = await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${pr.id}/approve`)
      .set('Authorization', `Bearer ${approverTokenA}`)
      .send({ reason: 'Second-person legal signoff' })
      .expect(201);
    const approvedPr =
      (approveRes.body as { data?: { status: string } }).data ??
      (approveRes.body as { status: string });
    expect(approvedPr.status).toBe('APPROVED');

    // Document transitioned to DELETION_PENDING, NOT physically deleted
    const docAfter = await prisma.document.findUniqueOrThrow({
      where: { id: docId },
    });
    expect(docAfter.status).toBe('DELETION_PENDING');
    expect(docAfter.deletionAuthorizedById).toBeTruthy();

    // Versions, storage objects, and quota accounting remain intact
    const versionsAfter = await prisma.documentVersion.findMany({
      where: { documentId: docId },
    });
    expect(versionsAfter.length).toBe(versionsBefore.length);
    const headRes = await storageService.headObject(
      versionsAfter[0].storageKey,
    );
    expect(headRes.exists).toBe(true);

    const usageAfter = await prisma.documentStorageUsage.findUniqueOrThrow({
      where: { organizationId: orgAId },
    });
    expect(usageAfter.usedBytes).toBe(usageBefore.usedBytes);
    expect(usageAfter.fileCount).toBe(usageBefore.fileCount);
  });

  it('prevents concurrent duplicate purge requests and concurrent double approvals', async () => {
    const docId = await makeSoftDeletedEligibleDoc('concurrent-doc');

    const [r1, r2] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/${docId}/purge-requests`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent create 1' }),
      request(httpServer)
        .post(`/api/v1/documents/${docId}/purge-requests`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ reason: 'Concurrent create 2' }),
    ]);
    expect([r1.status, r2.status].sort((a, b) => a - b)).toEqual([201, 409]);

    const winner = r1.status === 201 ? r1 : r2;
    const reqId =
      (winner.body as { data?: { id: string } }).data?.id ??
      (winner.body as { id: string }).id;

    const [a1, a2] = await Promise.all([
      request(httpServer)
        .post(`/api/v1/documents/purge-requests/${reqId}/approve`)
        .set('Authorization', `Bearer ${approverTokenA}`)
        .send({ reason: 'Concurrent approve 1' }),
      request(httpServer)
        .post(`/api/v1/documents/purge-requests/${reqId}/approve`)
        .set('Authorization', `Bearer ${approverTokenA}`)
        .send({ reason: 'Concurrent approve 2' }),
    ]);
    expect([a1.status, a2.status].sort((a, b) => a - b)).toEqual([201, 409]);
  });

  it('re-evaluates eligibility on approval and blocks when legal hold is placed or retention extended', async () => {
    const docHeldAfter = await makeSoftDeletedEligibleDoc('held-after-req');
    const c1 = await request(httpServer)
      .post(`/api/v1/documents/${docHeldAfter}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Eligible at request time' })
      .expect(201);
    const pr1Id =
      (c1.body as { data?: { id: string } }).data?.id ??
      (c1.body as { id: string }).id;

    await request(httpServer)
      .post('/api/v1/documents/legal-holds')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        scopeType: 'DOCUMENT',
        targetId: docHeldAfter,
        reason: 'Hold placed before approval',
      })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${pr1Id}/approve`)
      .set('Authorization', `Bearer ${approverTokenA}`)
      .send({ reason: 'Should fail due to new hold' })
      .expect(409);

    const docExtended = await makeSoftDeletedEligibleDoc('extended-after-req');
    const c2 = await request(httpServer)
      .post(`/api/v1/documents/${docExtended}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Eligible at request time' })
      .expect(201);
    const pr2Id =
      (c2.body as { data?: { id: string } }).data?.id ??
      (c2.body as { id: string }).id;

    await prisma.document.update({
      where: { id: docExtended },
      data: { retentionUntil: new Date(Date.now() + 86_400_000 * 30) },
    });

    await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${pr2Id}/approve`)
      .set('Authorization', `Bearer ${approverTokenA}`)
      .send({ reason: 'Should fail due to extended retention' })
      .expect(409);
  });

  it('supports reject and cancel while preserving audit and legal-hold history', async () => {
    const docRej = await makeSoftDeletedEligibleDoc('reject-doc');
    const cRej = await request(httpServer)
      .post(`/api/v1/documents/${docRej}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Request to reject' })
      .expect(201);
    const prRejId =
      (cRej.body as { data?: { id: string } }).data?.id ??
      (cRej.body as { id: string }).id;

    const rejRes = await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${prRejId}/reject`)
      .set('Authorization', `Bearer ${approverTokenA}`)
      .send({ reason: 'Keep for audit' })
      .expect(201);
    expect(
      (rejRes.body as { data?: { status: string } }).data?.status ??
        (rejRes.body as { status: string }).status,
    ).toBe('REJECTED');

    const docCan = await makeSoftDeletedEligibleDoc('cancel-doc');
    const cCan = await request(httpServer)
      .post(`/api/v1/documents/${docCan}/purge-requests`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Request to cancel' })
      .expect(201);
    const prCanId =
      (cCan.body as { data?: { id: string } }).data?.id ??
      (cCan.body as { id: string }).id;

    const canRes = await request(httpServer)
      .post(`/api/v1/documents/purge-requests/${prCanId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ reason: 'Withdrawn by requester' })
      .expect(201);
    expect(
      (canRes.body as { data?: { status: string } }).data?.status ??
        (canRes.body as { status: string }).status,
    ).toBe('CANCELLED');

    const logs = await prisma.documentAccessLog.findMany({
      where: {
        organizationId: orgAId,
        documentId: { in: [docRej, docCan] },
        action: {
          in: ['PURGE_REQUESTED', 'PURGE_REJECTED', 'PURGE_CANCELLED'],
        },
      },
    });
    expect(logs.map((l) => l.action)).toEqual(
      expect.arrayContaining([
        'PURGE_REQUESTED',
        'PURGE_REJECTED',
        'PURGE_CANCELLED',
      ]),
    );
  });
});
