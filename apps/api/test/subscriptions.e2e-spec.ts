import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHmac } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Subscriptions & Billing (Module 15) E2E', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let superAdminToken = '';
  let viewerToken = '';
  let orgAToken = '';
  let orgBToken = '';
  let orgAId = '';
  let orgBId = '';
  let proPlanId = '';
  let orderId = '';
  let paymentId = '';
  let invoiceId = '';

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

    await prisma.subscriptionRefund.deleteMany({});
    await prisma.paymentWebhookEvent.deleteMany({});
    await prisma.subscriptionPayment.deleteMany({});
    await prisma.subscriptionInvoiceLine.deleteMany({});
    await prisma.subscriptionInvoice.deleteMany({});
    await prisma.subscriptionHistory.deleteMany({});

    // Ensure a SUPER_ADMIN exists for tests
    await prisma.platformSession.deleteMany({});
    await prisma.platformInvitation.deleteMany({});
    await prisma.platformAdministrator.deleteMany({});

    const boot = await request(httpServer)
      .post('/api/v1/platform/auth/bootstrap')
      .send({
        email: 'billing-admin@optica.in',
        fullName: 'Billing Super Admin',
        password: 'SuperAdmin#2026Secure',
        bootstrapSecret,
      })
      .expect(201);
    superAdminToken = (boot.body as { accessToken: string }).accessToken;

    const invite = await request(httpServer)
      .post('/api/v1/platform/administrators/invite')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        email: 'billing-viewer@optica.in',
        fullName: 'Billing Viewer',
        role: 'PLATFORM_VIEWER',
      })
      .expect(201);
    const accept = await request(httpServer)
      .post('/api/v1/platform/auth/accept-invite')
      .send({
        token: (invite.body as { inviteToken: string }).inviteToken,
        password: 'ViewerPass#2026Secure',
      })
      .expect(201);
    viewerToken = (accept.body as { accessToken: string }).accessToken;

    // Register Org A and Org B via public auth register
    const suffix = Date.now().toString(36);
    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `orga-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'Alpha',
        organizationName: `Alpha Optical ${suffix}`,
        branchName: 'Alpha Main',
      })
      .expect(201);
    const regABody = regA.body as {
      data?: {
        accessToken: string;
        activeContext?: { organizationId: string };
        context?: { organizationId: string };
      };
      accessToken?: string;
    };
    orgAToken = regABody.data?.accessToken ?? regABody.accessToken ?? '';
    const meA = await request(httpServer)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(200);
    orgAId =
      (
        meA.body as {
          data?: { subscription: { organizationId: string } };
          subscription?: { organizationId: string };
        }
      ).data?.subscription.organizationId ??
      (meA.body as { subscription: { organizationId: string } }).subscription
        .organizationId;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `orgb-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'Beta',
        organizationName: `Beta Optical ${suffix}`,
        branchName: 'Beta Main',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { accessToken: string };
      accessToken?: string;
    };
    orgBToken = regBBody.data?.accessToken ?? regBBody.accessToken ?? '';
    const meB = await request(httpServer)
      .get('/api/v1/subscriptions/me')
      .set('Authorization', `Bearer ${orgBToken}`)
      .expect(200);
    orgBId =
      (
        meB.body as {
          data?: { subscription: { organizationId: string } };
          subscription?: { organizationId: string };
        }
      ).data?.subscription.organizationId ??
      (meB.body as { subscription: { organizationId: string } }).subscription
        .organizationId;
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks tenant users from platform billing and blocks PLATFORM_VIEWER from plan mutations', async () => {
    await request(httpServer)
      .get('/api/v1/platform/subscriptions/dashboard')
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(401);

    await request(httpServer)
      .post('/api/v1/platform/subscriptions/plans')
      .set('Authorization', `Bearer ${viewerToken}`)
      .send({
        code: 'UNAUTH',
        name: 'Unauth Plan',
        includedModules: ['auth'],
        monthlyPrice: 999,
        annualPrice: 9990,
      })
      .expect(403);
  });

  it('creates checkout order, rejects fake frontend verification, processes valid signed webhook idempotently, and isolates tenant accounting', async () => {
    const plansRes = await request(httpServer)
      .get('/api/v1/subscriptions/plans')
      .set('Authorization', `Bearer ${orgAToken}`)
      .expect(200);
    const plans =
      (plansRes.body as { data?: Array<{ id: string; code: string }> }).data ??
      (plansRes.body as Array<{ id: string; code: string }>);
    const proPlan = plans.find((p) => p.code === 'PROFESSIONAL') ?? plans[0];
    proPlanId = proPlan.id;

    const checkoutRes = await request(httpServer)
      .post('/api/v1/subscriptions/checkout')
      .set('Authorization', `Bearer ${orgAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        planId: proPlanId,
        billingCycle: 'MONTHLY',
        gateway: 'MOCK_SANDBOX',
      })
      .expect(201);

    const chkBody =
      (
        checkoutRes.body as {
          data?: { payment: { id: string; providerOrderId: string } };
          payment?: { id: string; providerOrderId: string };
        }
      ).data ??
      (checkoutRes.body as {
        payment: { id: string; providerOrderId: string };
      });
    paymentId = chkBody.payment.id;
    orderId = chkBody.payment.providerOrderId;

    // Frontend fake claim rejected
    await request(httpServer)
      .post('/api/v1/subscriptions/verify-payment')
      .set('Authorization', `Bearer ${orgAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        providerOrderId: orderId,
        providerPaymentId: 'fake_pay_1',
        signature: 'forged_signature',
      })
      .expect(401);

    // Invalid webhook signature rejected
    const webhookPayload = {
      eventId: `evt_${Date.now()}`,
      eventType: 'payment.captured',
      providerOrderId: orderId,
      providerPaymentId: `mock_pay_${Date.now()}`,
    };
    const rawBody = JSON.stringify(webhookPayload);

    await request(httpServer)
      .post('/api/v1/subscriptions/webhooks/mock_sandbox')
      .set('x-webhook-signature', 'invalid_sig')
      .send(webhookPayload)
      .expect(401);

    // Valid signed webhook captures payment, generates invoice, and activates subscription
    const validSig = createHmac('sha256', 'mock_webhook_secret')
      .update(rawBody)
      .digest('hex');

    const wh1 = await request(httpServer)
      .post('/api/v1/subscriptions/webhooks/mock_sandbox')
      .set('x-webhook-signature', validSig)
      .send(webhookPayload)
      .expect(201);
    const wh1Body =
      (wh1.body as { data?: { duplicate: boolean } }).data ??
      (wh1.body as { duplicate: boolean });
    expect(wh1Body.duplicate).toBe(false);

    // Duplicate webhook is ignored idempotently
    const wh2 = await request(httpServer)
      .post('/api/v1/subscriptions/webhooks/mock_sandbox')
      .set('x-webhook-signature', validSig)
      .send(webhookPayload)
      .expect(201);
    const wh2Body =
      (wh2.body as { data?: { duplicate: boolean } }).data ??
      (wh2.body as { duplicate: boolean });
    expect(wh2Body.duplicate).toBe(true);

    // Verify Org A has invoice and Org B cannot access Org A's invoice
    const invRes = await request(httpServer)
      .get('/api/v1/subscriptions/invoices')
      .set('Authorization', `Bearer ${orgAToken}`)
      .set('x-organization-id', orgAId)
      .expect(200);
    const invoices =
      (invRes.body as { data?: Array<{ id: string }> }).data ??
      (invRes.body as Array<{ id: string }>);
    expect(invoices.length).toBe(1);
    invoiceId = invoices[0].id;

    await request(httpServer)
      .get(`/api/v1/subscriptions/invoices/${invoiceId}`)
      .set('Authorization', `Bearer ${orgBToken}`)
      .set('x-organization-id', orgBId)
      .expect(404);

    // Verify zero vouchers leaked into Org A tenant accounting
    const tenantVoucherCount = await prisma.accountingVoucher.count({
      where: { organizationId: orgAId },
    });
    expect(tenantVoucherCount).toBe(0);
  });

  it('prevents double renewal for same billing period, enforces refund bounds, and blocks cancelled renewals', async () => {
    await request(httpServer)
      .post(`/api/v1/platform/subscriptions/organizations/${orgAId}/renew`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ periodKey: '2026-02' })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/platform/subscriptions/organizations/${orgAId}/renew`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ periodKey: '2026-02' })
      .expect(409);

    // Refund > payment amount rejected
    await request(httpServer)
      .post('/api/v1/platform/subscriptions/refunds')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        paymentId,
        amount: 999999,
        reason: 'Over-refund attempt',
      })
      .expect(400);

    // Valid partial refund + approval
    const rfReq = await request(httpServer)
      .post('/api/v1/platform/subscriptions/refunds')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        paymentId,
        amount: 100,
        reason: 'Goodwill billing adjustment',
      })
      .expect(201);
    const refundId = (rfReq.body as { id: string }).id;

    await request(httpServer)
      .post(`/api/v1/platform/subscriptions/refunds/${refundId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .expect(201);

    // Cancel immediately and ensure renewal is blocked
    await request(httpServer)
      .post('/api/v1/subscriptions/cancel')
      .set('Authorization', `Bearer ${orgAToken}`)
      .set('x-organization-id', orgAId)
      .send({ immediate: true, reason: 'Closing branch test' })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/platform/subscriptions/organizations/${orgAId}/renew`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ periodKey: '2026-03' })
      .expect(409);
  });
});
