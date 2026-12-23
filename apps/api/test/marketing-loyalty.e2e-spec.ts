import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import { Prisma } from '@prisma/client';
import { createHash, randomBytes } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { LoyaltyProgramService } from '../src/modules/marketing/loyalty-program.service';

type HttpServer = Parameters<typeof request>[0];

describe('Marketing & Loyalty (Module 17) E2E', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;
  let loyaltyProgramService: LoyaltyProgramService;

  let orgAId = '';
  let orgBId = '';
  let branchAId = '';
  let staffAToken = '';
  let staffBToken = '';
  let custAId = '';
  let custBId = '';
  let portalAToken = '';
  let accountAId = '';
  let rewardId = '';
  let referralId = '';
  let campaignId = '';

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
    loyaltyProgramService = app.get(LoyaltyProgramService);

    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `mkt-owner-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'MktA',
        organizationName: `Mkt Shop A ${suffix}`,
        branchName: 'Mkt A HQ',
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
    branchAId = (await prisma.branch.findFirst({
      where: { organizationId: orgAId },
    }))!.id;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `mkt-owner-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'MktB',
        organizationName: `Mkt Shop B ${suffix}`,
        branchName: 'Mkt B HQ',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    staffBToken = regBBody.data?.accessToken ?? regBBody.accessToken ?? '';
    orgBId =
      regBBody.data?.context?.organizationId ??
      regBBody.context?.organizationId ??
      '';

    const cA = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        customerNumber: `MC-A-${suffix}`,
        firstName: 'Priya',
        lastName: 'Nair',
        displayName: 'Priya Nair',
        email: `priya-${suffix}@gmail.com`,
        createdBranchId: branchAId,
      },
    });
    custAId = cA.id;

    await prisma.customerConsent.create({
      data: {
        organizationId: orgAId,
        customerId: custAId,
        marketingConsentStatus: 'OPTED_IN',
        emailMarketing: true,
        smsMarketing: true,
        whatsappMarketing: true,
      },
    });

    const cB = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        customerNumber: `MC-B-${suffix}`,
        firstName: 'Karan',
        lastName: 'Verma',
        displayName: 'Karan Verma',
        email: `karan-${suffix}@gmail.com`,
        createdBranchId: branchAId,
      },
    });
    custBId = cB.id;

    // Customer B is OPTED_OUT of marketing
    await prisma.customerConsent.create({
      data: {
        organizationId: orgAId,
        customerId: custBId,
        marketingConsentStatus: 'OPTED_OUT',
        emailMarketing: false,
        smsMarketing: false,
        whatsappMarketing: false,
      },
    });

    // Portal invite for Customer A
    const invToken = randomBytes(20).toString('hex');
    await prisma.customerPortalInvitation.create({
      data: {
        organizationId: orgAId,
        customerId: custAId,
        email: `priya-${suffix}@gmail.com`,
        tokenHash: createHash('sha256').update(invToken).digest('hex'),
        expiresAt: new Date(Date.now() + 86400000),
      },
    });

    const regPortal = await request(httpServer)
      .post('/api/v1/portal/auth/register')
      .send({
        email: `priya-${suffix}@gmail.com`,
        password: 'CustomerPass#2026',
        fullName: 'Priya Nair',
        inviteToken: invToken,
      })
      .expect(201);
    portalAToken =
      (
        regPortal.body as {
          data?: { accessToken: string };
          accessToken?: string;
        }
      ).data?.accessToken ??
      (regPortal.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  it('configures loyalty programme, awards points idempotently, handles partial return reversal, and reconciles ledger', async () => {
    await request(httpServer)
      .put('/api/v1/marketing/loyalty/program')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        name: 'VisionPlus Rewards',
        isActive: true,
        spendPerPoint: 100,
        pointsPerUnit: 10,
        pointMonetaryValue: 1,
        minPurchaseAmount: 500,
        minRedemptionPoints: 50,
        maxRedemptionPercent: 50,
      })
      .expect(200);

    const saleId = `11111111-1111-4111-8111-${Date.now().toString().slice(-12)}`;
    const earn1 = await loyaltyProgramService.earnPointsForSale({
      organizationId: orgAId,
      customerId: custAId,
      branchId: branchAId,
      saleId,
      eligibleAmount: new Prisma.Decimal('2000.00'),
    });
    expect(earn1.awarded).toBe(true);
    expect('points' in earn1 ? earn1.points : 0).toBe(200);

    // Duplicate earn trigger for same sale is idempotent
    const earn2 = await loyaltyProgramService.earnPointsForSale({
      organizationId: orgAId,
      customerId: custAId,
      branchId: branchAId,
      saleId,
      eligibleAmount: new Prisma.Decimal('2000.00'),
    });
    expect(earn2.awarded).toBe(false);

    // Partial return of 25% reverses 50 points -> 150 balance
    const rev = await loyaltyProgramService.reversePointsForReturn({
      organizationId: orgAId,
      customerId: custAId,
      branchId: branchAId,
      salesReturnId: `ret-${saleId}`,
      saleId,
      returnRatio: new Prisma.Decimal('0.25'),
    });
    expect(rev.reversed).toBe(true);
    expect('pointsToReverse' in rev ? rev.pointsToReverse : 0).toBe(50);

    accountAId = (await prisma.loyaltyAccount.findUnique({
      where: { customerId: custAId },
    }))!.id;

    const recRes = await request(httpServer)
      .get(`/api/v1/marketing/loyalty/accounts/${accountAId}/reconcile`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .expect(200);
    const recBody =
      (
        recRes.body as {
          data?: { isConsistent: boolean; cachedBalance: number };
          isConsistent?: boolean;
          cachedBalance?: number;
        }
      ).data ??
      (recRes.body as { isConsistent: boolean; cachedBalance: number });
    expect(recBody.isConsistent).toBe(true);
    expect(recBody.cachedBalance).toBe(150);

    // Org B cannot inspect Org A's loyalty account
    await request(httpServer)
      .get(`/api/v1/marketing/loyalty/accounts/${accountAId}`)
      .set('Authorization', `Bearer ${staffBToken}`)
      .set('x-organization-id', orgBId)
      .expect(404);
  });

  it('enforces reservation locking, reward catalogue redemption, coupons, and referral fraud rules', async () => {
    const resOrder = await request(httpServer)
      .post('/api/v1/marketing/loyalty/reserve')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        customerId: custAId,
        points: 50,
        eligibleInvoiceAmount: 1000,
      })
      .expect(201);
    const reservationId = (
      (resOrder.body as { data?: { id: string } }).data ??
      (resOrder.body as { id: string })
    ).id;

    await request(httpServer)
      .post(`/api/v1/marketing/loyalty/reservations/${reservationId}/consume`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({ saleId: 'sale-consume-1' })
      .expect(201);

    // Reward catalogue & portal redemption
    const rwdRes = await request(httpServer)
      .post('/api/v1/marketing/rewards')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({ name: 'Lens Cleaner', pointsRequired: 50 })
      .expect(201);
    rewardId = (
      (rwdRes.body as { data?: { id: string } }).data ??
      (rwdRes.body as { id: string })
    ).id;

    await request(httpServer)
      .post(`/api/v1/portal/loyalty/rewards/${rewardId}/redeem`)
      .set('Authorization', `Bearer ${portalAToken}`)
      .set('x-organization-id', orgAId)
      .expect(201);

    // Coupon creation & validation
    await request(httpServer)
      .post('/api/v1/marketing/coupons')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        code: 'OPTIC20',
        discountType: 'PERCENTAGE',
        discountValue: 20,
        maxDiscount: 300,
        minPurchaseAmount: 500,
      })
      .expect(201);

    const valRes = await request(httpServer)
      .post('/api/v1/marketing/coupons/validate')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({ code: 'OPTIC20', purchaseAmount: 2000, customerId: custAId })
      .expect(201);
    const valBody =
      (
        valRes.body as {
          data?: { discountAmount: string };
          discountAmount?: string;
        }
      ).data ?? (valRes.body as { discountAmount: string });
    expect(valBody.discountAmount).toBe('300.00');

    // Referral anti-self-referral & reward qualification
    await request(httpServer)
      .put('/api/v1/marketing/referrals/program')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        name: 'Refer a Friend',
        isActive: true,
        minQualifyingSpend: 500,
        referrerBonusPoints: 100,
        referredBonusPoints: 50,
      })
      .expect(200);

    await request(httpServer)
      .post('/api/v1/marketing/referrals')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({ referrerCustomerId: custAId, referredCustomerId: custAId })
      .expect(400);

    const refRes = await request(httpServer)
      .post('/api/v1/marketing/referrals')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({ referrerCustomerId: custAId, referredCustomerId: custBId })
      .expect(201);
    referralId = (
      (refRes.body as { data?: { id: string } }).data ??
      (refRes.body as { id: string })
    ).id;

    await request(httpServer)
      .post(`/api/v1/marketing/referrals/${referralId}/qualify`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        saleId: randomUUID(),
        saleAmount: 1200,
      })
      .expect(201);
  });

  it('executes campaign respecting consent and enforces portal/staff token isolation', async () => {
    const cmpRes = await request(httpServer)
      .post('/api/v1/marketing/campaigns')
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .send({
        name: 'Festive Eyewear Offer',
        campaignType: 'PROMOTIONAL',
        channel: 'IN_APP',
        messageSubject: '20% Off Frames',
        messageBody: 'Use code OPTIC20 at checkout!',
      })
      .expect(201);
    campaignId = (
      (cmpRes.body as { data?: { id: string } }).data ??
      (cmpRes.body as { id: string })
    ).id;

    await request(httpServer)
      .post(`/api/v1/marketing/campaigns/${campaignId}/approve`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .expect(201);

    const execRes = await request(httpServer)
      .post(`/api/v1/marketing/campaigns/${campaignId}/execute`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .set('x-organization-id', orgAId)
      .expect(201);
    const execBody =
      (
        execRes.body as {
          data?: { dispatchedCount: number; skippedConsentCount: number };
          dispatchedCount?: number;
          skippedConsentCount?: number;
        }
      ).data ??
      (execRes.body as {
        dispatchedCount: number;
        skippedConsentCount: number;
      });
    expect(execBody.dispatchedCount).toBe(1);
    expect(execBody.skippedConsentCount).toBe(1);

    // Portal token blocked on staff marketing APIs; staff token blocked on portal loyalty APIs
    await request(httpServer)
      .get('/api/v1/marketing/dashboard')
      .set('Authorization', `Bearer ${portalAToken}`)
      .expect(401);

    await request(httpServer)
      .get('/api/v1/portal/loyalty')
      .set('Authorization', `Bearer ${staffAToken}`)
      .expect(401);
  });
});
