import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
import { randomUUID as uuid } from 'crypto';
import request, { Response } from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { StructuredLoggerService } from '../src/common/logger/structured-logger.service';
import { PrismaService } from '../src/database/prisma.service';
import { ChartOfAccountsService } from '../src/modules/accounting/chart-of-accounts.service';
import { ReportsService as AccountingReportsService } from '../src/modules/accounting/reports.service';

function getData<T>(res: Response): T {
  const body = res.body as ApiSuccessResponse<T> & T;
  return body && typeof body === 'object' && 'data' in body ? body.data : body;
}

describe('OPTICA System-Wide Cross-Module Acceptance Scenarios A–J (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let coaService: ChartOfAccountsService;
  let accountingReports: AccountingReportsService;

  const createdOrgIds: string[] = [];
  const createdUserEmails: string[] = [];

  async function registerOrg(suffix: string) {
    const email = `sys.accept.${suffix}.${uuid().slice(0, 6)}@optica.in`;
    createdUserEmails.push(email);
    const res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Accept',
        lastName: suffix,
        organizationName: `Optica Acceptance ${suffix}`,
        branchName: 'HQ Branch',
      })
      .expect(201);
    const payload = getData<{
      accessToken: string;
      user: { id: string; email: string };
      context: { organizationId: string; activeBranchId: string };
    }>(res);
    createdOrgIds.push(payload.context.organizationId);
    return {
      userId: payload.user.id,
      email: payload.user.email,
      token: payload.accessToken,
      organizationId: payload.context.organizationId,
      branchId: payload.context.activeBranchId,
    };
  }

  function authHeaders(tenant: {
    token: string;
    organizationId: string;
    branchId?: string;
  }) {
    return {
      Authorization: `Bearer ${tenant.token}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: tenant.organizationId,
      ...(tenant.branchId
        ? { [CONTEXT_HEADERS.BRANCH_ID]: tenant.branchId }
        : {}),
    };
  }

  let tenant: Awaited<ReturnType<typeof registerOrg>>;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    prisma = moduleRef.get(PrismaService);
    const logger = moduleRef.get(StructuredLoggerService);
    coaService = moduleRef.get(ChartOfAccountsService);
    accountingReports = moduleRef.get(AccountingReportsService);

    app.setGlobalPrefix(API_PREFIX);
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    app.useGlobalFilters(new AllExceptionsFilter(logger));
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();

    tenant = await registerOrg('Main');
    await coaService.setupAccounting(tenant.organizationId, tenant.userId, {
      financialYearStartMonth: 4,
    });
  }, 30000);

  afterAll(async () => {
    if (prisma && createdOrgIds.length > 0) {
      await prisma.paymentAllocation.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salePayment.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesReturnItem.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesReturn.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesInvoice.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.sale.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.inventoryMovement.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.branchInventory.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.productVariant.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.product.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.customer.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.accountingPostingReference.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.accountingVoucher.deleteMany({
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

  it('Scenarios A, B, E: Optical Retail Sale -> Credit Collection -> Return -> Accounting & Analytics Reconciliation', async () => {
    const prod = await prisma.product.create({
      data: {
        organizationId: tenant.organizationId,
        productCode: `SYS-${uuid().slice(0, 6)}`,
        name: 'System Acceptance Frame',
        productType: 'SPECTACLE_FRAME',
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        organizationId: tenant.organizationId,
        productId: prod.id,
        sku: `SYS-SKU-${uuid().slice(0, 6)}`,
        variantName: 'Matte Black',
        attributes: {},
        sellingPrice: 1200,
      },
    });
    await prisma.branchInventory.create({
      data: {
        organizationId: tenant.organizationId,
        branchId: tenant.branchId,
        variantId: variant.id,
        quantityOnHand: 10,
        availableQuantity: 10,
        averageUnitCost: 600,
        totalValuation: 6000,
      },
    });
    const custRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(authHeaders(tenant))
      .send({
        firstName: 'Anita',
        lastName: 'Verma',
        primaryPhone: '9876543210',
      })
      .expect(201);
    const custId = getData<{ id: string }>(custRes).id;

    // Scenario A: Split payment sale (700 UPI + 500 CASH)
    const saleARes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(authHeaders(tenant))
      .send({
        customerId: custId,
        items: [{ productId: prod.id, variantId: variant.id, quantity: 1 }],
        payments: [
          { paymentMethod: 'UPI', amount: 700 },
          { paymentMethod: 'CASH', amount: 500, tenderedAmount: 600 },
        ],
      })
      .expect(201);
    const saleA = getData<{ id: string; grandTotal: string }>(saleARes);
    expect(Number(saleA.grandTotal)).toBe(1200);

    // Scenario B: Credit sale (1200) -> partial collection (500) -> credit dashboard
    const saleBRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(authHeaders(tenant))
      .send({
        customerId: custId,
        allowCreditSale: true,
        items: [{ productId: prod.id, variantId: variant.id, quantity: 1 }],
        payments: [{ paymentMethod: 'CREDIT', amount: 1200 }],
      })
      .expect(201);
    const saleB = getData<{ id: string }>(saleBRes);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/credit/collect`)
      .set(authHeaders(tenant))
      .send({
        customerId: custId,
        paymentMethod: 'CARD',
        amount: 500,
      })
      .expect(201);

    const creditDash = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/credit/dashboard`)
      .set(authHeaders(tenant))
      .expect(200);
    expect(
      getData<{ summary: { totalOutstandingCredit: number } }>(creditDash)
        .summary.totalOutstandingCredit,
    ).toBe(700);

    // Scenario E: Return 1 item from Sale A -> restores stock from 8 back to 9
    const saleAItems = await prisma.saleItem.findMany({
      where: { saleId: saleA.id },
    });
    const retRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/returns`)
      .set(authHeaders(tenant))
      .send({
        saleId: saleA.id,
        reason: 'CUSTOMER_CHANGED_MIND',
        items: [
          { saleItemId: saleAItems[0].id, quantity: 1, isRestockable: true },
        ],
      })
      .expect(201);
    const retId = getData<{ id: string }>(retRes).id;
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/returns/${retId}/approve`)
      .set(authHeaders(tenant))
      .expect(201);

    const invAfter = await prisma.branchInventory.findFirst({
      where: {
        organizationId: tenant.organizationId,
        branchId: tenant.branchId,
        variantId: variant.id,
      },
    });
    expect(Number(invAfter?.quantityOnHand)).toBe(9);

    // Analytics & Accounting Trial Balance reconciliation
    const analyticsSales = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/sales?preset=TODAY`)
      .set(authHeaders(tenant))
      .expect(200);
    const salesSummary = getData<{
      summary: {
        grossSales: number;
        totalCollectedPayments: number;
        totalBalanceDue: number;
      };
    }>(analyticsSales).summary;
    expect(salesSummary.grossSales).toBe(2400);
    expect(salesSummary.totalCollectedPayments).toBe(1700);
    expect(salesSummary.totalBalanceDue).toBe(700);

    const tb = await accountingReports.getTrialBalance(tenant.organizationId, {
      toDate: new Date().toISOString().slice(0, 10),
    });
    expect(tb.totals.isBalanced).toBe(true);
    expect(tb.totals.closingDebit).toBe(tb.totals.closingCredit);
    expect(saleB.id).toBeTruthy();
  }, 30000);

  it('Scenarios C, D, H, I: Optical Tools + Data Management Template/Export + Portal Isolation', async () => {
    // Optical Tools (Module 18) calculation verification
    const optRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/optical-tools/prescription/spherical-equivalent`)
      .set(authHeaders(tenant))
      .send({ od: { sphere: -2.0, cylinder: -1.0 } })
      .expect(201);
    expect(
      getData<{ od: { output: { sphericalEquivalent: string } } }>(optRes).od
        .output.sphericalEquivalent,
    ).toBe('-2.50');

    // Data Management (Module 20) template download
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/data-management/import-templates/CUSTOMERS`)
      .set(authHeaders(tenant))
      .expect(200);

    // Portal isolation: tenant JWT rejected on customer portal routes
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/portal/profile`)
      .set(authHeaders(tenant))
      .expect(401);
  }, 20000);
});
