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
    };
    expect(healthBody.database.status).toBe('UP');
    expect(healthBody.api.status).toBe('UP');
  });
});
