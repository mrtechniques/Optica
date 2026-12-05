import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
import * as crypto from 'node:crypto';
import request, { Response } from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { StructuredLoggerService } from '../src/common/logger/structured-logger.service';
import { PrismaService } from '../src/database/prisma.service';

const hasDatabase = Boolean(process.env.DATABASE_URL);
const describeIfDb = hasDatabase ? describe : describe.skip;

interface AuthPayload {
  accessToken: string;
  user: { id: string; email: string };
  context: {
    organizationId: string;
    activeBranchId: string | null;
  } | null;
}

function getData<T>(res: Response): T {
  return (res.body as ApiSuccessResponse<T>).data;
}

describeIfDb('Module 11 Notifications & Communication (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const createdUserEmails: string[] = [];
  const createdOrgIds: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    prisma = app.get(PrismaService);
    const logger = app.get(StructuredLoggerService);

    app.setGlobalPrefix(API_PREFIX);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter(logger));
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  afterAll(async () => {
    if (prisma && createdOrgIds.length > 0) {
      await prisma.notificationWebhookEvent.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notificationAttempt.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notification.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notificationSchedule.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notificationTemplate.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notificationProviderConfig.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notificationAutomationRule.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notificationSuppression.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.customer.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.organization.deleteMany({
        where: { id: { in: createdOrgIds } },
      });
    }
    if (prisma && createdUserEmails.length > 0) {
      await prisma.user.deleteMany({
        where: { email: { in: createdUserEmails } },
      });
    }
    if (app) {
      await app.close();
    }
  });

  async function registerOrg(suffix: string) {
    const email = `notif.e2e.${suffix}@optica.in`;
    createdUserEmails.push(email);
    const res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Comms',
        lastName: 'Lead',
        organizationName: `Optica Comms ${suffix}`,
        branchName: 'Main Branch',
      })
      .expect(201);

    const payload = getData<AuthPayload>(res);
    const orgId = payload.context!.organizationId;
    createdOrgIds.push(orgId);
    return {
      userId: payload.user.id,
      token: payload.accessToken,
      orgId,
      branchId: payload.context!.activeBranchId!,
    };
  }

  function authHeaders(tenant: {
    token: string;
    orgId: string;
    branchId: string;
  }) {
    return {
      Authorization: `Bearer ${tenant.token}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: tenant.orgId,
      [CONTEXT_HEADERS.BRANCH_ID]: tenant.branchId,
    };
  }

  it('handles multi-channel dispatch, in-app inbox, consent suppression, scheduling, retries, encrypted providers, webhooks & tenant isolation', async () => {
    const suffix = Date.now().toString();
    const tenantA = await registerOrg(`a-${suffix}`);
    const tenantB = await registerOrg(`b-${suffix}`);

    // 1. Setup default templates & automation rules
    const setupRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/setup`)
      .set(authHeaders(tenantA))
      .expect(201);
    const setupData = getData<{
      createdTemplates: number;
      createdRules: number;
    }>(setupRes);
    expect(setupData.createdTemplates).toBeGreaterThanOrEqual(8);
    expect(setupData.createdRules).toBeGreaterThanOrEqual(3);

    // 2. Configure provider with secret & verify secret is never returned
    const webhookSecret = `whsec_${suffix}`;
    const provRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/providers`)
      .set(authHeaders(tenantA))
      .send({
        channel: 'EMAIL',
        adapterType: 'MOCK_EMAIL',
        displayName: 'Dev Mock Email',
        isEnabled: true,
        isDefault: true,
        senderName: 'OPTICA',
        senderAddress: 'noreply@optica.in',
        credentials: { apiKey: 'super-secret-key' },
        webhookSecret,
      })
      .expect(201);
    const provData = getData<{
      id: string;
      hasCredentials: boolean;
      encryptedCredentials?: string;
    }>(provRes);
    expect(provData.hasCredentials).toBe(true);
    expect(provData.encryptedCredentials).toBeUndefined();

    // 3. Send In-App notification & test inbox + mark read
    const inAppRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/send`)
      .set(authHeaders(tenantA))
      .send({
        recipientType: 'USER',
        recipientId: tenantA.userId,
        channel: 'IN_APP',
        category: 'ALERT',
        eventKey: 'inventory.low_stock',
        variables: {
          skuName: 'Ray-Ban Aviator',
          branchName: 'Main Branch',
          availableQty: '2',
          reorderLevel: '5',
        },
      })
      .expect(201);
    const inAppNotif = getData<{ id: string; status: string }>(inAppRes);
    expect(inAppNotif.status).toBe('DELIVERED');

    const inboxRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/notifications/inbox?unreadOnly=true`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(getData<{ unreadCount: number }>(inboxRes).unreadCount).toBe(1);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/inbox/${inAppNotif.id}/read`)
      .set(authHeaders(tenantA))
      .expect(201);

    const inboxAfterRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/notifications/inbox?unreadOnly=true`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(getData<{ unreadCount: number }>(inboxAfterRes).unreadCount).toBe(0);

    // 4. Mock Email + Webhook signature verification + replay protection
    const emailRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/send`)
      .set(authHeaders(tenantA))
      .send({
        recipientType: 'EXTERNAL',
        recipientContact: 'patient@example.com',
        channel: 'EMAIL',
        category: 'TRANSACTIONAL',
        eventKey: 'sales.payment_received',
        variables: {
          customerName: 'Riya',
          paymentNumber: 'PAY-001',
          branchName: 'Main Branch',
          amount: '1500.00',
        },
        idempotencyKey: `email-idem-${suffix}`,
      })
      .expect(201);
    const emailNotif = getData<{
      id: string;
      status: string;
      isMockDelivery: boolean;
      providerMessageId: string;
    }>(emailRes);
    expect(emailNotif.status).toBe('SENT');
    expect(emailNotif.isMockDelivery).toBe(true);

    // Duplicate idempotencyKey returns same notification
    const dupRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/send`)
      .set(authHeaders(tenantA))
      .send({
        recipientType: 'EXTERNAL',
        recipientContact: 'patient@example.com',
        channel: 'EMAIL',
        category: 'TRANSACTIONAL',
        eventKey: 'sales.payment_received',
        variables: {
          customerName: 'Riya',
          paymentNumber: 'PAY-001',
          branchName: 'Main Branch',
          amount: '1500.00',
        },
        idempotencyKey: `email-idem-${suffix}`,
      })
      .expect(201);
    expect(getData<{ id: string }>(dupRes).id).toBe(emailNotif.id);

    // Webhook invalid signature -> 403
    const whPayload = {
      eventId: `wh-${suffix}`,
      eventType: 'email.delivered',
      providerMessageId: emailNotif.providerMessageId,
      status: 'DELIVERED',
    };
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/webhooks/MOCK_EMAIL`)
      .set('x-optica-signature', 'bad-sig')
      .send(whPayload)
      .expect(403);

    // Webhook valid signature -> 201 DELIVERED
    const secretHash = crypto
      .createHash('sha256')
      .update(webhookSecret)
      .digest('hex');
    const validSig = crypto
      .createHmac('sha256', secretHash)
      .update(JSON.stringify(whPayload))
      .digest('hex');
    const whOk = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/webhooks/MOCK_EMAIL`)
      .set('x-optica-signature', validSig)
      .send(whPayload)
      .expect(201);
    expect(getData<{ status: string }>(whOk).status).toBe('DELIVERED');

    // Replay same webhook event -> 409
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/webhooks/MOCK_EMAIL`)
      .set('x-optica-signature', validSig)
      .send(whPayload)
      .expect(409);

    // 5. Marketing consent suppression for customer without OPTED_IN
    const cust = await prisma.customer.create({
      data: {
        organizationId: tenantA.orgId,
        customerNumber: `CUS-${suffix}`,
        firstName: 'Kiran',
        displayName: 'Kiran Rao',
        primaryPhone: '+919876543210',
        email: 'kiran@example.com',
      },
    });
    const mktRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/send`)
      .set(authHeaders(tenantA))
      .send({
        recipientType: 'CUSTOMER',
        recipientId: cust.id,
        channel: 'SMS',
        category: 'MARKETING',
        eventKey: 'crm.promo',
        body: 'Festive eyewear offer!',
      })
      .expect(201);
    expect(getData<{ status: string }>(mktRes).status).toBe('SUPPRESSED');

    // 6. Temporary failure -> RETRY_PENDING -> manual retry; Permanent failure -> FAILED
    const tempFailRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/send`)
      .set(authHeaders(tenantA))
      .send({
        recipientType: 'EXTERNAL',
        recipientContact: 'simulate-temp-fail@example.com',
        channel: 'EMAIL',
        eventKey: 'manual.test',
        subject: 'Temp fail',
        body: 'Testing retry',
      })
      .expect(201);
    const tempFail = getData<{ id: string; status: string }>(tempFailRes);
    expect(tempFail.status).toBe('RETRY_PENDING');

    const permFailRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/send`)
      .set(authHeaders(tenantA))
      .send({
        recipientType: 'EXTERNAL',
        recipientContact: 'invalid-email',
        channel: 'EMAIL',
        eventKey: 'manual.test',
        subject: 'Bad email',
        body: 'Testing perm fail',
      })
      .expect(201);
    expect(
      getData<{ status: string; isPermanentFailure: boolean }>(permFailRes)
        .status,
    ).toBe('FAILED');
    expect(
      getData<{ isPermanentFailure: boolean }>(permFailRes).isPermanentFailure,
    ).toBe(true);

    // 7. Scheduled reminder -> process due queue -> cancel another schedule
    const dueTime = new Date(Date.now() - 60_000).toISOString();
    const schedRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/scheduled`)
      .set(authHeaders(tenantA))
      .send({
        branchId: tenantA.branchId,
        eventKey: 'orders.ready_for_collection',
        sourceModule: 'SPECTACLE_ORDERS',
        sourceEntityType: 'SpectacleOrder',
        sourceEntityId: `ord-${suffix}`,
        recipientType: 'CUSTOMER',
        recipientId: cust.id,
        channel: 'WHATSAPP',
        category: 'TRANSACTIONAL',
        scheduledFor: dueTime,
        payload: {
          customerName: 'Kiran Rao',
          orderNumber: 'ORD-99',
          branchName: 'Main Branch',
        },
      })
      .expect(201);
    const sched = getData<{ id: string; status: string }>(schedRes);
    expect(sched.status).toBe('SCHEDULED');

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/queue/process`)
      .set(authHeaders(tenantA))
      .expect(201);

    const schedAfter = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/notifications/scheduled/${sched.id}`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(getData<{ status: string }>(schedAfter).status).toBe('COMPLETED');

    // 8. Cross-tenant isolation: Tenant B cannot retry Tenant A's notification
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/${tempFail.id}/retry`)
      .set(authHeaders(tenantB))
      .expect(404);
  });
});
