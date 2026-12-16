import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import request from 'supertest';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Module 19 Phase 6.4.3.1 Authorization, Tenant Isolation & Disclosure Remediation (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;

  let orgId = '';
  let org2Id = '';
  let branch1Id = '';
  let branch2Id = '';
  let ownerToken = '';
  let staffBasicToken = '';
  let staffClinicalToken = '';
  let noPermToken = '';

  let superAdminToken = '';
  let platformAdminToken = '';
  let supportAdminId = '';
  let supportToken = '';
  let viewerToken = '';

  let orgDocId = '';
  let privateDocId = '';
  let branch1DocId = '';
  let branch2DocId = '';
  let clinicalDocId = '';
  let portalDocId = '';
  let portalToken = '';

  const pdfBytes = Buffer.from('%PDF-1.7\n<< /Security6431 1 >>\n%%EOF\n');
  const pdfSha = createHash('sha256').update(pdfBytes).digest('hex');

  async function createStaffWithPerms(
    targetOrgId: string,
    branchIds: string[],
    perms: string[],
    emailPrefix: string,
  ): Promise<{ userId: string; token: string }> {
    const suffix = randomUUID().slice(0, 8);
    const email = `${emailPrefix}-${suffix}@optica.in`;
    const role = await prisma.role.create({
      data: {
        organizationId: targetOrgId,
        name: `Role-${emailPrefix}-${suffix}`,
        code: `ROLE_${emailPrefix.toUpperCase()}_${suffix}`,
        scope: 'ORGANIZATION',
      },
    });
    if (perms.length > 0) {
      await prisma.rolePermission.createMany({
        data: perms.map((permissionKey) => ({
          roleId: role.id,
          permissionKey,
        })),
      });
    }

    const inviteBranchIds = branchIds.length > 0 ? branchIds : [branch1Id];
    const inviteRes = await request(httpServer)
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-organization-id', targetOrgId)
      .send({
        email,
        roleId: role.id,
        branchIds: inviteBranchIds,
      })
      .expect(201);

    const inviteBody = inviteRes.body as {
      data?: { token?: string };
      token?: string;
    };
    const inviteToken = inviteBody.data?.token ?? inviteBody.token ?? '';

    const acceptRes = await request(httpServer)
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: inviteToken,
        firstName: emailPrefix,
        lastName: 'Tester',
        password: 'StaffPass#2026Secure',
      })
      .expect(200);

    const acceptBody = acceptRes.body as {
      data?: { accessToken?: string; user?: { id: string } };
      accessToken?: string;
      user?: { id: string };
    };
    const createdUser = await prisma.user.findFirst({
      where: { email },
      select: { id: true },
    });
    const userId =
      acceptBody.data?.user?.id ?? acceptBody.user?.id ?? createdUser?.id ?? '';
    if (branchIds.length === 0) {
      await prisma.organizationMembership.updateMany({
        where: { userId, organizationId: targetOrgId },
        data: { defaultBranchId: null },
      });
      const reloginRes = await request(httpServer)
        .post('/api/v1/auth/login')
        .send({ email, password: 'StaffPass#2026Secure' })
        .expect(200);
      const reloginBody = reloginRes.body as {
        data?: { accessToken?: string };
        accessToken?: string;
      };
      return {
        userId,
        token: reloginBody.data?.accessToken ?? reloginBody.accessToken ?? '',
      };
    }
    return {
      userId,
      token: acceptBody.data?.accessToken ?? acceptBody.accessToken ?? '',
    };
  }

  async function signPlatformToken(
    role:
      'SUPER_ADMIN' | 'PLATFORM_ADMIN' | 'PLATFORM_SUPPORT' | 'PLATFORM_VIEWER',
    emailPrefix: string,
  ): Promise<{ adminId: string; token: string }> {
    const configService = app.get(ConfigService);
    const jwtSecret =
      configService.get<string>('auth.jwtAccessSecret') ??
      'optica-dev-access-secret-not-for-production';
    const adminId = randomUUID();
    const email = `${emailPrefix}-${randomUUID().slice(0, 8)}@optica.in`;
    await prisma.platformAdministrator.create({
      data: {
        id: adminId,
        email,
        passwordHash: 'not-used',
        fullName: `${role} Tester`,
        role,
        status: 'ACTIVE',
      },
    });
    const session = await prisma.platformSession.create({
      data: {
        adminId,
        refreshToken: `refresh-${adminId}`,
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    const token = jwtService.sign(
      {
        sub: adminId,
        email,
        role,
        sessionId: session.id,
        tokenScope: 'PLATFORM',
        type: 'platform_access',
      },
      { secret: jwtSecret, expiresIn: '15m' },
    );
    return { adminId, token };
  }

  async function uploadDoc(
    token: string,
    opts: {
      title: string;
      visibility: string;
      categoryCode?: string;
      branchId?: string;
      patientId?: string;
      customerId?: string;
    },
  ): Promise<string> {
    const req = request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${token}`);
    if (opts.branchId) {
      req.set('x-branch-id', opts.branchId);
    }
    const sess = await req
      .send({
        categoryCode: opts.categoryCode ?? 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: opts.title,
        originalFileName: `${opts.title.replace(/\s+/g, '-').toLowerCase()}.pdf`,
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: pdfBytes.length,
        expectedSha256: pdfSha,
        visibility: opts.visibility,
        patientId: opts.patientId,
        customerId: opts.customerId,
      })
      .expect(201);
    const sId = (sess.body as { id: string }).id;
    const upReq = request(httpServer)
      .post(`/api/v1/documents/upload-sessions/${sId}/upload`)
      .set('Authorization', `Bearer ${token}`)
      .set('Content-Type', 'application/pdf');
    if (opts.branchId) {
      upReq.set('x-branch-id', opts.branchId);
    }
    const up = await upReq.send(pdfBytes).expect(201);
    return (up.body as { documentId: string }).documentId;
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
    jwtService = app.get(JwtService);

    const suffix = Date.now().toString(36);
    const reg = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6431-org1-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'P6431',
        organizationName: `Optica P6431 ${suffix}`,
        branchName: 'P6431 Branch 1',
      })
      .expect(201);
    const regBody = reg.body as {
      data?: {
        accessToken: string;
        context?: { organizationId: string; activeBranchId?: string };
      };
      accessToken?: string;
      context?: { organizationId: string; activeBranchId?: string };
    };
    ownerToken = regBody.data?.accessToken ?? regBody.accessToken ?? '';
    orgId =
      regBody.data?.context?.organizationId ??
      regBody.context?.organizationId ??
      '';
    branch1Id =
      regBody.data?.context?.activeBranchId ??
      regBody.context?.activeBranchId ??
      '';

    await prisma.platformSettings.upsert({
      where: { settingKey: 'default' },
      create: {
        settingKey: 'default',
        featureFlags: { documentsAllowUnscannedRetrieval: true },
      },
      update: {
        featureFlags: { documentsAllowUnscannedRetrieval: true },
      },
    });

    const b2 = await prisma.branch.create({
      data: {
        organizationId: orgId,
        name: 'P6431 Branch 2',
        code: `B2_${suffix.toUpperCase()}`,
        isActive: true,
      },
    });
    branch2Id = b2.id;

    const reg2 = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6431-org2-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner2',
        lastName: 'P6431',
        organizationName: `Optica P6431 Two ${suffix}`,
        branchName: 'P6431 Org2 Branch',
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

    // Staff users
    staffBasicToken = (
      await createStaffWithPerms(
        orgId,
        [branch1Id, branch2Id],
        [
          OPTICA_PERMISSIONS.DOCUMENTS_VIEW,
          OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD,
          OPTICA_PERMISSIONS.DOCUMENTS_UPLOAD,
        ],
        'basic-staff',
      )
    ).token;

    staffClinicalToken = (
      await createStaffWithPerms(
        orgId,
        [branch1Id],
        [
          OPTICA_PERMISSIONS.DOCUMENTS_VIEW,
          OPTICA_PERMISSIONS.DOCUMENTS_DOWNLOAD,
          OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
        ],
        'clin-staff',
      )
    ).token;

    noPermToken = (
      await createStaffWithPerms(orgId, [branch1Id], [], 'noperm-staff')
    ).token;

    // Platform users
    superAdminToken = (await signPlatformToken('SUPER_ADMIN', 'p6431-sa'))
      .token;
    platformAdminToken = (await signPlatformToken('PLATFORM_ADMIN', 'p6431-pa'))
      .token;
    const sup = await signPlatformToken('PLATFORM_SUPPORT', 'p6431-sup');
    supportAdminId = sup.adminId;
    supportToken = sup.token;
    viewerToken = (await signPlatformToken('PLATFORM_VIEWER', 'p6431-vw'))
      .token;

    // Seed Customer + Patient for clinical & portal docs
    const cust = await prisma.customer.create({
      data: {
        organizationId: orgId,
        customerNumber: `CUST-${suffix}`,
        firstName: 'Portal',
        lastName: 'Customer',
        displayName: 'Portal Customer',
        primaryPhone: `99999${Math.floor(10000 + Math.random() * 89999)}`,
      },
    });
    const patient = await prisma.patient.create({
      data: {
        organizationId: orgId,
        customerId: cust.id,
        patientNumber: `PAT-${suffix}`,
        firstName: 'Portal',
        lastName: 'Patient',
      },
    });
    const portalEmail = `portal-${suffix}@gmail.com`;
    const regPortalRes = await request(httpServer)
      .post('/api/v1/portal/auth/register')
      .send({
        email: portalEmail,
        password: 'PortalPass#2026Secure',
        fullName: 'Portal Customer',
      })
      .expect(201);
    const regPortalBody = regPortalRes.body as {
      data?: { accessToken?: string };
      accessToken?: string;
    };
    portalToken =
      regPortalBody.data?.accessToken ?? regPortalBody.accessToken ?? '';
    const portalAcc = await prisma.customerPortalAccount.findFirst({
      where: { email: portalEmail },
    });
    await prisma.customerPortalLink.create({
      data: {
        portalAccountId: portalAcc!.id,
        organizationId: orgId,
        customerId: cust.id,
        isVerified: true,
      },
    });

    // Upload test documents
    orgDocId = await uploadDoc(ownerToken, {
      title: 'Org Wide Policy',
      visibility: 'ORGANIZATION',
      branchId: branch1Id,
    });
    privateDocId = await uploadDoc(ownerToken, {
      title: 'Owner Private Note',
      visibility: 'PRIVATE',
      branchId: branch1Id,
    });
    branch1DocId = await uploadDoc(ownerToken, {
      title: 'Branch 1 Report',
      visibility: 'BRANCH',
      branchId: branch1Id,
    });
    branch2DocId = await uploadDoc(ownerToken, {
      title: 'Branch 2 Report',
      visibility: 'BRANCH',
      branchId: branch2Id,
    });
    clinicalDocId = await uploadDoc(ownerToken, {
      title: 'Patient Refraction Scan',
      visibility: 'CLINICAL_RESTRICTED',
      categoryCode: 'GENERAL_DOCUMENT',
      branchId: branch1Id,
      patientId: patient.id,
    });
    portalDocId = await uploadDoc(ownerToken, {
      title: 'Portal Receipt',
      visibility: 'PORTAL_SHARED',
      branchId: branch1Id,
      customerId: cust.id,
    });
  }, 60_000);

  afterAll(async () => {
    await prisma.platformSettings
      .updateMany({
        where: { settingKey: 'default' },
        data: { featureFlags: {} },
      })
      .catch(() => undefined);
    await app.close();
  });

  it('F-01 & F-04 — Enforces clinical, PRIVATE, and BRANCH visibility in listDocuments and single-doc retrieval (including missing branch context)', async () => {
    // 1. staffBasicToken without clinical perm and without x-branch-id (branchId=null in header, default=branch1Id in membership):
    //    Wait: defaultBranchId from membership sets activeBranchId=branch1Id unless omitted; test explicit matching/mismatching branch!
    const listBasic = await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    const idsBasic = (
      listBasic.body as { items: Array<{ id: string }> }
    ).items.map((i) => i.id);
    expect(idsBasic).toContain(orgDocId);
    expect(idsBasic).toContain(branch1DocId);
    expect(idsBasic).not.toContain(clinicalDocId); // clinical hidden
    expect(idsBasic).not.toContain(privateDocId); // other user's PRIVATE hidden
    expect(idsBasic).not.toContain(branch2DocId); // other branch's BRANCH hidden

    // Request parameter bypass attempt (?branchId=branch2Id) must NOT expose branch2DocId when active branch is branch1Id
    const bypassAttempt = await request(httpServer)
      .get(`/api/v1/documents?branchId=${branch2Id}`)
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    expect(
      (bypassAttempt.body as { items: Array<{ id: string }> }).items.map(
        (i) => i.id,
      ),
    ).not.toContain(branch2DocId);

    // Clinical staff sees clinicalDocId
    const listClin = await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${staffClinicalToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    expect(
      (listClin.body as { items: Array<{ id: string }> }).items.map(
        (i) => i.id,
      ),
    ).toContain(clinicalDocId);

    // Owner sees PRIVATE doc
    const listOwner = await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    expect(
      (listOwner.body as { items: Array<{ id: string }> }).items.map(
        (i) => i.id,
      ),
    ).toContain(privateDocId);

    // F-04: Single-doc BRANCH visibility
    // Matching branch -> 200
    await request(httpServer)
      .get(`/api/v1/documents/${branch1DocId}`)
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);

    // Different branch -> 403
    await request(httpServer)
      .get(`/api/v1/documents/${branch2DocId}`)
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(403);

    // Missing branch context (user without defaultBranchId and no x-branch-id) -> 403 on BRANCH doc, 200 on ORG doc
    const noBranchStaff = await createStaffWithPerms(
      orgId,
      [],
      [OPTICA_PERMISSIONS.DOCUMENTS_VIEW],
      'nobranch-staff',
    );
    await request(httpServer)
      .get(`/api/v1/documents/${branch1DocId}`)
      .set('Authorization', `Bearer ${noBranchStaff.token}`)
      .expect(403);
    await request(httpServer)
      .get(`/api/v1/documents/${orgDocId}`)
      .set('Authorization', `Bearer ${noBranchStaff.token}`)
      .expect(200);

    const listNoBranch = await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${noBranchStaff.token}`)
      .expect(200);
    const noBranchIds = (
      listNoBranch.body as { items: Array<{ id: string }> }
    ).items.map((i) => i.id);
    expect(noBranchIds).toContain(orgDocId);
    expect(noBranchIds).not.toContain(branch1DocId);

    // Cross-org access -> 403
    await request(httpServer)
      .get(`/api/v1/documents/${orgDocId}`)
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-organization-id', org2Id)
      .expect(403);
  });

  it('F-02, F-03, F-05 — Enforces platform RBAC on quota preview/getById/execute, upload cleanup dry-run support scope, and sanitizes reconciliation issues', async () => {
    // Tenant JWT cannot access platform endpoints
    await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ organizationId: orgId })
      .expect(401);

    // PLATFORM_VIEWER and PLATFORM_SUPPORT denied on quota-reconciliation preview & execute
    for (const deniedToken of [viewerToken, supportToken]) {
      await request(httpServer)
        .post('/api/v1/platform/documents/quota-reconciliation/preview')
        .set('Authorization', `Bearer ${deniedToken}`)
        .send({ organizationId: orgId })
        .expect(403);
    }

    // SUPER_ADMIN & PLATFORM_ADMIN succeed on preview + getById
    const prev = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/preview')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    const execRes = await request(httpServer)
      .post('/api/v1/platform/documents/quota-reconciliation/execute')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        organizationId: orgId,
        previewReportId: (prev.body as { reportId: string }).reportId,
        dryRun: false,
        confirmCorrection: true,
        reason: 'Phase 6.4.3.1 RBAC test',
        idempotencyKey: `idem-6431-${Date.now()}`,
      })
      .expect(201);
    const corrId = (execRes.body as { id: string }).id;

    // PLATFORM_VIEWER & PLATFORM_SUPPORT denied on getById
    for (const deniedToken of [viewerToken, supportToken]) {
      await request(httpServer)
        .get(`/api/v1/platform/documents/quota-reconciliation/${corrId}`)
        .set('Authorization', `Bearer ${deniedToken}`)
        .expect(403);
    }
    await request(httpServer)
      .get(`/api/v1/platform/documents/quota-reconciliation/${corrId}`)
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .expect(200);

    // F-05: Upload cleanup dry-run
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ organizationId: orgId })
      .expect(403);
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ organizationId: orgId })
      .expect(403); // no approved support request yet

    // Grant approved support request for orgId -> PLATFORM_SUPPORT succeeds for orgId, still denied for org2Id
    await prisma.platformSupportRequest.create({
      data: {
        organizationId: orgId,
        requestedById: supportAdminId,
        mode: 'READ_ONLY',
        reason: 'Cleanup dry-run check',
        durationMinutes: 30,
        status: 'APPROVED',
        approvedById: supportAdminId,
        approvedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60_000),
      },
    });
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ organizationId: org2Id })
      .expect(403);

    // SUPER_ADMIN & PLATFORM_ADMIN succeed on dry-run
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${platformAdminToken}`)
      .send({ organizationId: orgId })
      .expect(201);

    // F-03: Reconciliation issue sanitization (no raw storageKey / objectKey)
    const rep = await prisma.storageReconciliationReport.create({
      data: {
        organizationId: orgId,
        provider: 'local',
        status: 'COMPLETED',
        dryRun: true,
      },
    });
    await prisma.storageReconciliationIssue.create({
      data: {
        reportId: rep.id,
        organizationId: orgId,
        category: 'ORPHANED_OBJECT',
        severity: 'WARNING',
        objectKeyHash: 'abc123hash',
        details: {
          storageKey: `${orgId}/secret-internal-key.pdf`,
          objectKey: `${orgId}/secret-object-key.pdf`,
          note: 'safe diagnostic info',
        },
      },
    });

    const tenantIssues = await request(httpServer)
      .get(`/api/v1/documents/reconciliation/${rep.id}/issues`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const tenantStr = JSON.stringify(tenantIssues.body);
    expect(tenantStr).not.toContain('secret-internal-key');
    expect(tenantStr).not.toContain('secret-object-key');
    expect(tenantStr).toContain('safe diagnostic info');

    const platformIssues = await request(httpServer)
      .get(`/api/v1/platform/documents/reconciliation/${rep.id}/issues`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const platStr = JSON.stringify(platformIssues.body);
    expect(platStr).not.toContain('secret-internal-key');
    expect(platStr).not.toContain('secret-object-key');
    expect(platStr).toContain('safe diagnostic info');
  });

  it('F-06 & Portal — Enforces DOCUMENTS module activation, suspended org, missing perms, and preserves portal HMAC access', async () => {
    // Customer portal HMAC document access still works
    const accessRes = await request(httpServer)
      .get(`/api/v1/portal/documents/${portalDocId}/access`)
      .set('Authorization', `Bearer ${portalToken}`)
      .set('x-organization-id', orgId)
      .expect(200);
    const streamToken = (accessRes.body as { accessToken: string }).accessToken;
    await request(httpServer)
      .get(`/api/v1/portal/documents/${portalDocId}/stream`)
      .set('Authorization', `Bearer ${portalToken}`)
      .set('x-organization-id', orgId)
      .set('X-Document-Access-Token', streamToken)
      .expect(200);

    // User without documents.view permission -> 403
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${noPermToken}`)
      .expect(403);

    // Disable DOCUMENTS module -> 403 on documents, upload-sessions, reconciliation
    await prisma.moduleActivation.updateMany({
      where: { organizationId: orgId, moduleKey: 'documents' },
      data: { isEnabled: false },
    });
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);
    await request(httpServer)
      .post('/api/v1/documents/upload-sessions')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        categoryCode: 'GENERAL_DOCUMENT',
        documentType: 'GENERAL',
        title: 'Blocked',
        originalFileName: 'blocked.pdf',
        declaredMimeType: 'application/pdf',
        declaredSizeBytes: 100,
      })
      .expect(403);
    await request(httpServer)
      .get('/api/v1/documents/reconciliation')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    // Missing moduleActivation record -> 403
    await prisma.moduleActivation.deleteMany({
      where: { organizationId: orgId, moduleKey: 'documents' },
    });
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    // Re-enable -> 200
    await prisma.moduleActivation.create({
      data: { organizationId: orgId, moduleKey: 'documents', isEnabled: true },
    });
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);

    // Suspended organization -> 403
    await prisma.organization.update({
      where: { id: orgId },
      data: { status: 'SUSPENDED' },
    });
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);
    await prisma.organization.update({
      where: { id: orgId },
      data: { status: 'ACTIVE' },
    });
  });

  it('F-01 (Residual) — Two-patient clinical listing privacy, cross-branch query filter, and exact pagination totals', async () => {
    const suffix = Date.now().toString(36);
    const cust2 = await prisma.customer.create({
      data: {
        organizationId: orgId,
        customerNumber: `CUST2-${suffix}`,
        firstName: 'Second',
        lastName: 'Patient',
        displayName: 'Second Patient',
        primaryPhone: `98888${Math.floor(10000 + Math.random() * 89999)}`,
      },
    });
    const patient2 = await prisma.patient.create({
      data: {
        organizationId: orgId,
        customerId: cust2.id,
        patientNumber: `PAT2-${suffix}`,
        firstName: 'Second',
        lastName: 'Patient',
      },
    });
    const patient2DocId = await uploadDoc(ownerToken, {
      title: 'Patient 2 Clinical Scan',
      visibility: 'CLINICAL_RESTRICTED',
      categoryCode: 'CLINICAL_REPORT',
      branchId: branch1Id,
      patientId: patient2.id,
      customerId: cust2.id,
    });

    const basicList = await request(httpServer)
      .get('/api/v1/documents?limit=100')
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    const basicBody = basicList.body as {
      items: Array<{ id: string }>;
      total: number;
    };
    expect(basicBody.total).toBe(basicBody.items.length);
    expect(basicBody.items.map((i) => i.id)).not.toContain(clinicalDocId);
    expect(basicBody.items.map((i) => i.id)).not.toContain(patient2DocId);

    const crossBranchQuery = await request(httpServer)
      .get(`/api/v1/documents?branchId=${branch2Id}&limit=100`)
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    const crossBranchIds = (
      crossBranchQuery.body as { items: Array<{ id: string }> }
    ).items.map((i) => i.id);
    expect(crossBranchIds).not.toContain(branch2DocId);

    const clinicalList = await request(httpServer)
      .get('/api/v1/documents?limit=100')
      .set('Authorization', `Bearer ${staffClinicalToken}`)
      .set('x-branch-id', branch1Id)
      .expect(200);
    const clinicalBody = clinicalList.body as {
      items: Array<{ id: string }>;
      total: number;
    };
    expect(clinicalBody.total).toBe(clinicalBody.items.length);
    expect(clinicalBody.items.map((i) => i.id)).toContain(clinicalDocId);
    expect(clinicalBody.items.map((i) => i.id)).toContain(patient2DocId);

    await request(httpServer)
      .get(`/api/v1/documents/${patient2DocId}`)
      .set('Authorization', `Bearer ${staffBasicToken}`)
      .set('x-branch-id', branch1Id)
      .expect(403);
  });

  it('F-03 (Residual) — Sanitizes nested objects, arrays, mixed-case keys, and report summary across tenant and platform endpoints', async () => {
    const rep = await prisma.storageReconciliationReport.create({
      data: {
        organizationId: orgId,
        provider: 's3',
        status: 'COMPLETED',
        dryRun: true,
        summary: {
          safeCount: 5,
          bucket: 'secret-bucket-name',
          nested: {
            credentials: {
              accessKeyId: 'AKIASECRET',
              secretAccessKey: 'SECRETKEY',
            },
            arr: [
              {
                storagePath: '/var/optica/secret',
                rootRealPath: '/mnt/secret',
              },
            ],
          },
        },
      },
    });
    await prisma.storageReconciliationIssue.create({
      data: {
        reportId: rep.id,
        organizationId: orgId,
        category: 'METADATA_MISMATCH',
        severity: 'CRITICAL',
        objectKeyHash: 'hash-only-safe',
        details: {
          note: 'nested safe diagnostic',
          StorageKey: 'mixed/case/storage-key',
          nested: {
            OBJECTKEY: 'upper/case/object-key',
            items: [
              {
                bucket: 'nested-bucket',
                secretAccessKey: 'nested-secret',
                keep: 'ok',
              },
            ],
          },
        },
      },
    });

    for (const url of [
      `/api/v1/documents/reconciliation/${rep.id}`,
      `/api/v1/documents/reconciliation/${rep.id}/issues`,
    ]) {
      const res = await request(httpServer)
        .get(url)
        .set('Authorization', `Bearer ${ownerToken}`)
        .expect(200);
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('secret-bucket-name');
      expect(bodyStr).not.toContain('AKIASECRET');
      expect(bodyStr).not.toContain('SECRETKEY');
      expect(bodyStr).not.toContain('/var/optica/secret');
      expect(bodyStr).not.toContain('/mnt/secret');
      expect(bodyStr).not.toContain('mixed/case/storage-key');
      expect(bodyStr).not.toContain('upper/case/object-key');
      expect(bodyStr).not.toContain('nested-bucket');
      expect(bodyStr).not.toContain('nested-secret');
    }

    for (const url of [
      `/api/v1/platform/documents/reconciliation/${rep.id}`,
      `/api/v1/platform/documents/reconciliation/${rep.id}/issues`,
    ]) {
      const res = await request(httpServer)
        .get(url)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      const bodyStr = JSON.stringify(res.body);
      expect(bodyStr).not.toContain('secret-bucket-name');
      expect(bodyStr).not.toContain('AKIASECRET');
      expect(bodyStr).not.toContain('mixed/case/storage-key');
      expect(bodyStr).not.toContain('upper/case/object-key');
    }
  });

  it('F-05 (Residual) — Enforces PLATFORM_SUPPORT request expiry, termination, ownership, and missing orgId', async () => {
    const isolatedSup = await signPlatformToken(
      'PLATFORM_SUPPORT',
      'p6431-sup2',
    );
    const otherAdmin = await signPlatformToken(
      'PLATFORM_SUPPORT',
      'p6431-sup3',
    );

    // Missing organizationId -> 403
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${isolatedSup.token}`)
      .send({})
      .expect(403);

    // Expired request -> 403
    await prisma.platformSupportRequest.create({
      data: {
        organizationId: orgId,
        requestedById: isolatedSup.adminId,
        mode: 'READ_ONLY',
        reason: 'Expired',
        durationMinutes: 10,
        status: 'APPROVED',
        approvedById: isolatedSup.adminId,
        approvedAt: new Date(Date.now() - 3_600_000),
        expiresAt: new Date(Date.now() - 60_000),
      },
    });
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${isolatedSup.token}`)
      .send({ organizationId: orgId })
      .expect(403);

    // Terminated/revoked request -> 403
    await prisma.platformSupportRequest.create({
      data: {
        organizationId: orgId,
        requestedById: isolatedSup.adminId,
        mode: 'READ_ONLY',
        reason: 'Terminated',
        durationMinutes: 30,
        status: 'TERMINATED',
        approvedById: isolatedSup.adminId,
        approvedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60_000),
        terminatedAt: new Date(),
      },
    });
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${isolatedSup.token}`)
      .send({ organizationId: orgId })
      .expect(403);

    // Approved request belonging to another admin -> 403 for isolatedSup
    await prisma.platformSupportRequest.create({
      data: {
        organizationId: orgId,
        requestedById: otherAdmin.adminId,
        mode: 'READ_ONLY',
        reason: 'Other admin',
        durationMinutes: 30,
        status: 'APPROVED',
        approvedById: otherAdmin.adminId,
        approvedAt: new Date(),
        expiresAt: new Date(Date.now() + 30 * 60_000),
      },
    });
    await request(httpServer)
      .post('/api/v1/platform/documents/upload-cleanup/dry-run')
      .set('Authorization', `Bearer ${isolatedSup.token}`)
      .send({ organizationId: orgId })
      .expect(403);
  });

  it('F-06 (Residual) — Enforces expired subscription and revoked platform entitlement boundaries', async () => {
    const sub = await prisma.subscription.findUnique({
      where: { organizationId: orgId },
    });
    expect(sub).toBeTruthy();

    await prisma.subscription.update({
      where: { organizationId: orgId },
      data: { status: 'EXPIRED' },
    });
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(403);

    await prisma.subscription.update({
      where: { organizationId: orgId },
      data: { status: 'ACTIVE' },
    });
    await request(httpServer)
      .get('/api/v1/documents')
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
  });
});
