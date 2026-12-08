import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Customer Portal (Module 16) E2E', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;

  let orgAId = '';
  let orgBId = '';
  let branchAId = '';
  let staffAToken = '';

  let custAId = '';
  let custBId = '';
  let custAInOrgBId = '';

  let portalAToken = '';
  let portalBToken = '';

  let wearerRxId = '';
  let expiredRepRxId = '';
  let validRepRxId = '';
  let orderAId = '';
  let invoiceBId = '';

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

    await prisma.customerPortalSupportMessage.deleteMany({});
    await prisma.customerPortalSupportTicket.deleteMany({});
    await prisma.customerPortalSession.deleteMany({});
    await prisma.customerPortalInvitation.deleteMany({});
    await prisma.customerPortalLink.deleteMany({});
    await prisma.customerPortalAccount.deleteMany({});

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `portal-owner-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'ShopA',
        organizationName: `Portal Shop A ${suffix}`,
        branchName: 'Shop A Main',
      })
      .expect(201);
    const regABody = regA.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    staffAToken = regABody.data?.accessToken ?? regABody.accessToken ?? '';
    orgAId =
      regABody.data?.context?.organizationId ??
      regABody.context?.organizationId ??
      '';
    const branchA = await prisma.branch.findFirst({
      where: { organizationId: orgAId },
    });
    branchAId = branchA!.id;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `portal-owner-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'ShopB',
        organizationName: `Portal Shop B ${suffix}`,
        branchName: 'Shop B Main',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { context?: { organizationId: string } };
      context?: { organizationId: string };
    };
    orgBId =
      regBBody.data?.context?.organizationId ??
      regBBody.context?.organizationId ??
      '';
    const branchB = await prisma.branch.findFirst({
      where: { organizationId: orgBId },
    });

    // Seed Customer A (payer), Customer B (wearer), and Customer A in Org B
    const custA = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        customerNumber: `C-A-${suffix}`,
        firstName: 'Ananya',
        lastName: 'Rao',
        displayName: 'Ananya Rao',
        email: `ananya-${suffix}@gmail.com`,
      },
    });
    custAId = custA.id;

    const custB = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        customerNumber: `C-B-${suffix}`,
        firstName: 'Rohan',
        lastName: 'Mehta',
        displayName: 'Rohan Mehta',
        email: `rohan-${suffix}@gmail.com`,
      },
    });
    custBId = custB.id;

    const custAOrgB = await prisma.customer.create({
      data: {
        organizationId: orgBId,
        customerNumber: `C-AB-${suffix}`,
        firstName: 'Ananya',
        lastName: 'Rao',
        displayName: 'Ananya Rao',
        email: `ananya-${suffix}@gmail.com`,
      },
    });
    custAInOrgBId = custAOrgB.id;

    // Create Wearer Patient (Customer B) + Expired Rep Patient + Valid Rep Patient
    const patWearer = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        customerId: custBId,
        patientNumber: `PAT-W-${suffix}`,
        firstName: 'Rohan',
        lastName: 'Mehta',
      },
    });
    const patExpiredRep = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        patientNumber: `PAT-E-${suffix}`,
        firstName: 'Expired',
        lastName: 'Dependent',
      },
    });
    const patValidRep = await prisma.patient.create({
      data: {
        organizationId: orgAId,
        patientNumber: `PAT-V-${suffix}`,
        firstName: 'Valid',
        lastName: 'Child',
      },
    });

    await prisma.patientRepresentative.create({
      data: {
        organizationId: orgAId,
        patientId: patExpiredRep.id,
        representativeCustomerId: custAId,
        relationship: 'PARENT',
        isAuthorizedRepresentative: true,
        validUntil: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000),
        status: 'ACTIVE',
      },
    });
    await prisma.patientRepresentative.create({
      data: {
        organizationId: orgAId,
        patientId: patValidRep.id,
        representativeCustomerId: custAId,
        relationship: 'PARENT',
        isAuthorizedRepresentative: true,
        validUntil: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
        status: 'ACTIVE',
      },
    });

    const rxW = await prisma.prescription.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        patientId: patWearer.id,
        prescriptionNumber: `RX-W-${suffix}`,
        status: 'ISSUED',
        issuedDate: new Date(),
      },
    });
    wearerRxId = rxW.id;

    const rxE = await prisma.prescription.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        patientId: patExpiredRep.id,
        prescriptionNumber: `RX-E-${suffix}`,
        status: 'ISSUED',
        issuedDate: new Date(),
      },
    });
    expiredRepRxId = rxE.id;

    const rxV = await prisma.prescription.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        patientId: patValidRep.id,
        prescriptionNumber: `RX-V-${suffix}`,
        status: 'ISSUED',
        issuedDate: new Date(),
      },
    });
    validRepRxId = rxV.id;

    // Order where Customer A is payerCustomerId and Customer B is wearerCustomerId
    const orderA = await prisma.spectacleOrder.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        orderNumber: `ORD-A-${suffix}`,
        payerCustomerId: custAId,
        wearerCustomerId: custBId,
        patientId: patWearer.id,
        status: 'CONFIRMED',
      },
    });
    orderAId = orderA.id;

    // Invoice for Customer B in Org A (must NOT be visible to Customer A)
    const saleB = await prisma.sale.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        saleNumber: `SAL-B-${suffix}`,
        customerId: custBId,
        status: 'COMPLETED',
      },
    });
    const invB = await prisma.salesInvoice.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        saleId: saleB.id,
        invoiceNumber: `INV-B-${suffix}`,
        financialYear: '2026-27',
        invoiceType: 'TAX_INVOICE',
        sellerSnapshot: {},
        buyerSnapshot: {},
        lineItemsSnapshot: [],
      },
    });
    invoiceBId = invB.id;

    // Issue invitations for Customer A (Org A + Org B) and Customer B (Org A)
    const invTokenA = randomBytes(20).toString('hex');
    const invTokenAOrgB = randomBytes(20).toString('hex');
    const invTokenB = randomBytes(20).toString('hex');

    await prisma.customerPortalInvitation.createMany({
      data: [
        {
          organizationId: orgAId,
          customerId: custAId,
          email: `ananya-${suffix}@gmail.com`,
          tokenHash: createHash('sha256').update(invTokenA).digest('hex'),
          expiresAt: new Date(Date.now() + 86400000),
        },
        {
          organizationId: orgBId,
          customerId: custAInOrgBId,
          email: `ananya-${suffix}@gmail.com`,
          tokenHash: createHash('sha256').update(invTokenAOrgB).digest('hex'),
          expiresAt: new Date(Date.now() + 86400000),
        },
        {
          organizationId: orgAId,
          customerId: custBId,
          email: `rohan-${suffix}@gmail.com`,
          tokenHash: createHash('sha256').update(invTokenB).digest('hex'),
          expiresAt: new Date(Date.now() + 86400000),
        },
      ],
    });

    const regPortalA = await request(httpServer)
      .post('/api/v1/portal/auth/register')
      .send({
        email: `ananya-${suffix}@gmail.com`,
        password: 'CustomerPass#2026',
        fullName: 'Ananya Rao',
        inviteToken: invTokenA,
      })
      .expect(201);
    portalAToken =
      (
        regPortalA.body as {
          data?: { accessToken: string };
          accessToken?: string;
        }
      ).data?.accessToken ??
      (regPortalA.body as { accessToken: string }).accessToken;

    await request(httpServer)
      .post('/api/v1/portal/auth/accept-invite')
      .set('Authorization', `Bearer ${portalAToken}`)
      .send({ inviteToken: invTokenAOrgB })
      .expect(201);

    const regPortalB = await request(httpServer)
      .post('/api/v1/portal/auth/register')
      .send({
        email: `rohan-${suffix}@gmail.com`,
        password: 'CustomerPass#2026',
        fullName: 'Rohan Mehta',
        inviteToken: invTokenB,
      })
      .expect(201);
    portalBToken =
      (
        regPortalB.body as {
          data?: { accessToken: string };
          accessToken?: string;
        }
      ).data?.accessToken ??
      (regPortalB.body as { accessToken: string }).accessToken;

    // Ensure branchB exists so Org B is active
    expect(branchB).toBeDefined();
  });

  afterAll(async () => {
    await app.close();
  });

  it('enforces strict token scope isolation between staff, platform, and customer portal', async () => {
    await request(httpServer)
      .get('/api/v1/portal/dashboard')
      .set('Authorization', `Bearer ${staffAToken}`)
      .expect(401);

    await request(httpServer)
      .get('/api/v1/organizations/current')
      .set('Authorization', `Bearer ${portalAToken}`)
      .expect(401);

    await request(httpServer)
      .get('/api/v1/platform/dashboard')
      .set('Authorization', `Bearer ${portalAToken}`)
      .expect(401);
  });

  it('enforces prescription clinical privacy: blocks payer & expired rep, allows valid rep', async () => {
    // Customer A is payer on Order A (for wearer Customer B) -> MUST NOT access wearer Rx
    await request(httpServer)
      .get(`/api/v1/portal/prescriptions/${wearerRxId}`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .expect(403);

    // Expired representative -> MUST NOT access Rx
    await request(httpServer)
      .get(`/api/v1/portal/prescriptions/${expiredRepRxId}`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .expect(403);

    // Valid representative -> ALLOWED
    await request(httpServer)
      .get(`/api/v1/portal/prescriptions/${validRepRxId}`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .expect(200);
  });

  it('prevents cross-customer invoice/order access and supports multi-shop switching', async () => {
    // Customer A cannot view Customer B's invoice
    await request(httpServer)
      .get(`/api/v1/portal/invoices/${invoiceBId}`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .expect(404);

    // Customer A (payer) can track Order A in Org A, but NOT from Org B context
    await request(httpServer)
      .get(`/api/v1/portal/orders/${orderAId}`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .expect(200);

    await request(httpServer)
      .get(`/api/v1/portal/orders/${orderAId}`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgBId)
      .expect(404);
  });

  it('prevents overlapping appointment booking and revokes session on logout', async () => {
    const start = '2026-12-20T10:30:00.000Z';
    const end = '2026-12-20T11:00:00.000Z';

    await request(httpServer)
      .post('/api/v1/portal/appointments')
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        branchId: branchAId,
        appointmentDate: '2026-12-20',
        startTime: start,
        endTime: end,
        reason: 'Routine checkup',
      })
      .expect(201);

    await request(httpServer)
      .post('/api/v1/portal/appointments')
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        branchId: branchAId,
        appointmentDate: '2026-12-20',
        startTime: start,
        endTime: end,
        reason: 'Duplicate slot',
      })
      .expect(409);

    // Customer B logout revokes session
    await request(httpServer)
      .post('/api/v1/portal/auth/logout')
      .set('Authorization', `Bearer ${portalBToken}`)
      .expect(201);

    await request(httpServer)
      .get('/api/v1/portal/dashboard')
      .set('Authorization', `Bearer ${portalBToken}`)
      .expect(401);
  });
});
