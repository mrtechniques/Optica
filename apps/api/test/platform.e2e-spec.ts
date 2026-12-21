import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Platform Administration (Module 14) E2E', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let jwtService: JwtService;
  let superAdminToken = '';
  let viewerToken = '';
  let viewerAdminId = '';
  let provisionedOrgId = '';
  let supportRequestId = '';

  const bootstrapSecret =
    process.env.PLATFORM_BOOTSTRAP_SECRET || 'optica-e2e-bootstrap-secret';

  beforeAll(async () => {
    process.env.PLATFORM_BOOTSTRAP_SECRET = bootstrapSecret;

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
    jwtService = new JwtService({});

    await prisma.platformAuditLog.deleteMany({});
    await prisma.platformSupportRequest.deleteMany({});
    await prisma.organizationModuleEntitlement.deleteMany({});
    await prisma.organizationStatusHistory.deleteMany({});
    await prisma.platformSession.deleteMany({});
    await prisma.platformInvitation.deleteMany({});
    await prisma.platformAdministrator.deleteMany({});
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects tenant/non-platform JWTs on /api/v1/platform/* (401)', async () => {
    const fakeTenantToken = jwtService.sign(
      { sub: 'tenant-user-1', email: 'owner@store.in', role: 'OWNER' },
      {
        secret:
          process.env.JWT_ACCESS_SECRET ||
          process.env.JWT_SECRET ||
          'dev-secret',
      },
    );

    await request(httpServer)
      .get('/api/v1/platform/dashboard')
      .set('Authorization', `Bearer ${fakeTenantToken}`)
      .expect(401);
  });

  it('bootstraps initial SUPER_ADMIN once and blocks second bootstrap', async () => {
    const statusRes = await request(httpServer)
      .get('/api/v1/platform/auth/bootstrap-status')
      .expect(200);
    const statusBody = statusRes.body as { requiresBootstrap: boolean };
    expect(statusBody.requiresBootstrap).toBe(true);

    const bootRes = await request(httpServer)
      .post('/api/v1/platform/auth/bootstrap')
      .send({
        email: 'superadmin@optica.in',
        fullName: 'OPTICA Super Admin',
        password: 'SuperAdmin#2026Secure',
        bootstrapSecret,
      })
      .expect(201);

    const bootBody = bootRes.body as {
      accessToken: string;
      admin: { role: string };
    };
    expect(bootBody.accessToken).toBeDefined();
    expect(bootBody.admin.role).toBe('SUPER_ADMIN');
    superAdminToken = bootBody.accessToken;

    await request(httpServer)
      .post('/api/v1/platform/auth/bootstrap')
      .send({
        email: 'attacker@optica.in',
        fullName: 'Attacker',
        password: 'Attacker#2026Secure',
        bootstrapSecret,
      })
      .expect(409);
  });

  it('provisions an organization, suspends with reason, reactivates, and preserves history', async () => {
    const uniqueSuffix = Date.now().toString(36);
    const provRes = await request(httpServer)
      .post('/api/v1/platform/organizations')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: `Test Optical ${uniqueSuffix}`,
        legalName: `Test Optical Pvt Ltd ${uniqueSuffix}`,
        ownerEmail: `owner-${uniqueSuffix}@testoptical.in`,
        ownerFullName: 'Rajesh Sharma',
        ownerPassword: 'OwnerPass#2026',
        gstin: '27ABCDE1234F1Z5',
      })
      .expect(201);

    const provBody = provRes.body as { org: { id: string } };
    provisionedOrgId = provBody.org.id;
    expect(provisionedOrgId).toBeDefined();

    await request(httpServer)
      .post(`/api/v1/platform/organizations/${provisionedOrgId}/suspend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Non-payment overdue invoice #INV-991' })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/platform/organizations/${provisionedOrgId}/reactivate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Payment cleared via NEFT' })
      .expect(201);

    const histRes = await request(httpServer)
      .get(`/api/v1/platform/organizations/${provisionedOrgId}/history`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    const histBody = histRes.body as { history: unknown[] };
    expect(histBody.history.length).toBeGreaterThanOrEqual(3);
  });

  it('manages org module entitlements and blocks revoking core modules', async () => {
    await request(httpServer)
      .post(`/api/v1/platform/organizations/${provisionedOrgId}/modules/grant`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ moduleKey: 'clinic', notes: 'Pilot clinic enabled' })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/platform/organizations/${provisionedOrgId}/modules/revoke`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ moduleKey: 'auth' })
      .expect(400);
  });

  it('invites PLATFORM_VIEWER, enforces 403 on mutations, and revokes sessions cleanly', async () => {
    const inviteRes = await request(httpServer)
      .post('/api/v1/platform/administrators/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: 'viewer@optica.in',
        fullName: 'Platform Auditor',
        role: 'PLATFORM_VIEWER',
      })
      .expect(201);

    const inviteBody = inviteRes.body as { inviteToken: string };
    const acceptRes = await request(httpServer)
      .post('/api/v1/platform/auth/accept-invite')
      .send({
        token: inviteBody.inviteToken,
        password: 'ViewerPass#2026Secure',
      })
      .expect(201);

    const acceptBody = acceptRes.body as {
      accessToken: string;
      admin: { id: string };
    };
    viewerToken = acceptBody.accessToken;
    viewerAdminId = acceptBody.admin.id;

    await request(httpServer)
      .get('/api/v1/platform/dashboard')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(200);

    await request(httpServer)
      .patch('/api/v1/platform/settings')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({ maintenanceMode: true })
      .expect(403);

    await request(httpServer)
      .post(`/api/v1/platform/administrators/${viewerAdminId}/revoke-sessions`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);

    await request(httpServer)
      .get('/api/v1/platform/dashboard')
      .set('Authorization', `Bearer ${viewerToken}`)
      .expect(401);
  });

  it('handles support access request -> approve -> terminate and records audit logs', async () => {
    const reqRes = await request(httpServer)
      .post('/api/v1/platform/support-access/requests')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        organizationId: provisionedOrgId,
        mode: 'READ_ONLY',
        durationMinutes: 30,
        reason: 'Investigate GST invoice rounding report',
        ticketReference: 'SUP-1042',
      })
      .expect(201);

    const reqBody = reqRes.body as { id: string };
    supportRequestId = reqBody.id;

    await request(httpServer)
      .post(
        `/api/v1/platform/support-access/requests/${supportRequestId}/approve`,
      )
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({})
      .expect(201);

    await request(httpServer)
      .post(
        `/api/v1/platform/support-access/requests/${supportRequestId}/terminate`,
      )
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Issue resolved' })
      .expect(201);

    const auditRes = await request(httpServer)
      .get('/api/v1/platform/audit-logs?limit=20')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    const auditBody = auditRes.body as { items: unknown[] };
    expect(auditBody.items.length).toBeGreaterThanOrEqual(5);
  });

  it('returns live system health diagnostics', async () => {
    const healthRes = await request(httpServer)
      .get('/api/v1/platform/system-health')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);

    const healthBody = healthRes.body as {
      database: { status: string };
      api: { status: string };
      queuesAndPipelines?: {
        bullmq?: { status: string; workerMode: string };
      };
    };
    expect(healthBody.database.status).toBe('UP');
    expect(healthBody.api.status).toBe('UP');
    expect(healthBody.queuesAndPipelines?.bullmq).toBeDefined();
  });

  it('enforces platform RBAC, queue allowlisting, and credential redaction on queue health endpoints', async () => {
    // Unauthenticated rejected (401)
    await request(httpServer).get('/api/v1/platform/queues/health').expect(401);

    // Tenant owner token cannot access platform queue endpoints
    const regTenant = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `p6-tenant-${Date.now().toString(36)}@optica.in`,
        password: 'TenantPass#2026Secure',
        firstName: 'Tenant',
        lastName: 'User',
        organizationName: `Tenant Queue Test ${Date.now().toString(36)}`,
        branchName: 'HQ',
      })
      .expect(201);
    const tenantBody = regTenant.body as {
      data?: { accessToken: string };
      accessToken?: string;
    };
    const tenantToken =
      tenantBody.data?.accessToken ?? tenantBody.accessToken ?? '';

    await request(httpServer)
      .get('/api/v1/platform/queues/health')
      .set('Authorization', `Bearer ${tenantToken}`)
      .expect(401);

    // Super admin can read queue health without leaking Redis credentials
    const qHealth = await request(httpServer)
      .get('/api/v1/platform/queues/health')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const qBody = qHealth.body as {
      status: string;
      workerMode: string;
      workersActive: boolean;
      redis: { status: string };
    };
    expect(['UP', 'DOWN', 'DISABLED']).toContain(qBody.status);
    expect(JSON.stringify(qBody)).not.toContain('password');

    // Arbitrary queue name rejected (400)
    await request(httpServer)
      .get('/api/v1/platform/queues/arbitrary-evil-queue/failed')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(400);

    // When Redis is unavailable/disabled, failed-job inspection returns explicit 503
    if (qBody.status !== 'UP') {
      await request(httpServer)
        .get('/api/v1/platform/queues/optica-document-operations/failed')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(503);
    }
  });

  it('rejects platform JWT on tenant routes, exposes enriched dashboard & backup status, and enforces scoped support inspection expiry/revocation', async () => {
    // 1. Platform JWT rejected on tenant endpoint
    await request(httpServer)
      .get('/api/v1/sales')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(401);

    // 2. Enriched dashboard metrics
    const dashRes = await request(httpServer)
      .get('/api/v1/platform/dashboard')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const dashBody = dashRes.body as {
      subscriptions?: {
        active: number;
        trial: number;
        expired: number;
        expiringSoon: number;
      };
      storage?: { usedBytes: number; fileCount: number };
      platform?: { enabledModules: number };
      activity?: { backgroundJobFailures24h: number };
    };
    expect(dashBody.subscriptions).toBeDefined();
    expect(dashBody.storage).toBeDefined();
    expect(typeof dashBody.platform?.enabledModules).toBe('number');
    expect(typeof dashBody.activity?.backgroundJobFailures24h).toBe('number');

    // 3. System health reports explicit NOT_CONFIGURED backup status & storage usage
    const healthRes = await request(httpServer)
      .get('/api/v1/platform/system-health')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const healthBody = healthRes.body as {
      storage?: { provider: string; usedBytes: number };
      backup?: { status: string; lastSuccessfulBackupAt: null };
    };
    expect(healthBody.storage).toBeDefined();
    expect(healthBody.backup?.status).toBe('NOT_CONFIGURED');
    expect(healthBody.backup?.lastSuccessfulBackupAt).toBeNull();

    // 4. Support access scoped inspection: APPROVED -> 200 -> TERMINATED -> 403
    const reqRes = await request(httpServer)
      .post('/api/v1/platform/support-access/requests')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        organizationId: provisionedOrgId,
        mode: 'LIMITED_SUPPORT',
        durationMinutes: 15,
        reason: 'Verify scoped inspection & audit trail',
      })
      .expect(201);
    const reqId = (reqRes.body as { id: string }).id;

    // Pending request cannot be inspected -> 403
    await request(httpServer)
      .get(`/api/v1/platform/support-access/requests/${reqId}/inspect`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(403);

    await request(httpServer)
      .post(`/api/v1/platform/support-access/requests/${reqId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Approved for inspection test' })
      .expect(201);

    const inspectRes = await request(httpServer)
      .get(`/api/v1/platform/support-access/requests/${reqId}/inspect`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(200);
    const inspectBody = inspectRes.body as {
      supportSession: {
        readOnlyEnforced: boolean;
        clinicalAccessPermitted: boolean;
      };
    };
    expect(inspectBody.supportSession.readOnlyEnforced).toBe(true);
    expect(inspectBody.supportSession.clinicalAccessPermitted).toBe(false);

    // Terminate and verify subsequent inspection is blocked (403)
    await request(httpServer)
      .post(`/api/v1/platform/support-access/requests/${reqId}/terminate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Test complete' })
      .expect(201);

    await request(httpServer)
      .get(`/api/v1/platform/support-access/requests/${reqId}/inspect`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(403);
  });
});
