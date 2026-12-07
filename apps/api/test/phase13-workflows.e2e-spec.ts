import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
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

describeIfDb('Phase 13 Cross-Module Workflows & Integrity (e2e)', () => {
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
      await prisma.accountingVoucher.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.ledgerAccount.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.accountGroup.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.fiscalYear.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesInvoice.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salePayment.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.sale.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.stockTransfer.deleteMany({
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

  it('executes retail sale -> invoice -> accounting posting -> financial consistency, branch transfer, concurrency guard & EXPLAIN ANALYZE', async () => {
    const ts = Date.now();
    const email = `p13.owner.${ts}@optica.in`;
    createdUserEmails.push(email);

    const regRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Phase13',
        lastName: 'Owner',
        organizationName: `Optica Phase13 ${ts}`,
        branchName: 'Branch A',
      })
      .expect(201);

    const auth = getData<AuthPayload>(regRes);
    const orgId = auth.context!.organizationId;
    const branchAId = auth.context!.activeBranchId!;
    createdOrgIds.push(orgId);

    const headersA = {
      Authorization: `Bearer ${auth.accessToken}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: orgId,
      [CONTEXT_HEADERS.BRANCH_ID]: branchAId,
    };

    // Setup Accounting & Notifications
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/setup`)
      .set(headersA)
      .send({ financialYearStartMonth: 4 })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/notifications/setup`)
      .set(headersA)
      .expect(201);

    // Create Branch B
    const brBRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/branches`)
      .set(headersA)
      .send({
        code: `BRB${String(ts).slice(-4)}`,
        name: 'Branch B',
        city: 'Pune',
        state: 'Maharashtra',
      })
      .expect(201);
    const branchBId = getData<{ id: string }>(brBRes).id;

    // Create Customer
    const custRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(headersA)
      .send({
        firstName: 'Ananya',
        lastName: 'Sharma',
        primaryPhone: '+919820012345',
        email: `ananya.${ts}@example.com`,
      })
      .expect(201);
    const customerId = getData<{ id: string }>(custRes).id;

    // Create Product + Variant + Opening Stock (10 units)
    const prodRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/products`)
      .set(headersA)
      .send({
        productCode: `P13-${ts}`,
        name: 'Ray-Ban Clubmaster',
        productType: 'SPECTACLE_FRAME',
        inventoryUnit: 'PIECE',
        hsnCode: '9003',
        gstRate: '12.00',
        taxCategory: 'TAXABLE_GST',
        variants: [
          {
            sku: `SKU-P13-${ts}`,
            variantName: 'Black Gold 51mm',
            sellingPrice: '4000.00',
            purchaseCost: '2000.00',
          },
        ],
      })
      .expect(201);
    const variantId = getData<{ variants: Array<{ id: string }> }>(prodRes)
      .variants[0].id;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/opening-stock`)
      .set(headersA)
      .send({
        variantId,
        quantity: '10',
        unitCost: '2000',
      })
      .expect(201);

    // Workflow 1: POS Checkout (1 unit)
    const saleRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(headersA)
      .send({
        customerId,
        idempotencyKey: `p13-sale-${ts}`,
        items: [
          {
            productId: getData<{ id: string }>(prodRes).id,
            variantId,
            quantity: '1',
          },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '4000' }],
      })
      .expect(201);
    const completedSale = getData<{
      id: string;
      grandTotal: string;
      invoices: Array<{ id: string }>;
    }>(saleRes);
    expect(Number(completedSale.grandTotal)).toBe(4000);
    const invoiceId = completedSale.invoices[0].id;

    // Concurrent idempotent posting to Accounting (must succeed once, reject duplicate with 409)
    const [post1, post2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/${API_PREFIX}/accounting/postings/sales-invoice/${invoiceId}`)
        .set(headersA),
      request(app.getHttpServer())
        .post(`/${API_PREFIX}/accounting/postings/sales-invoice/${invoiceId}`)
        .set(headersA),
    ]);
    const statuses = [post1.status, post2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const paymentAlloc = await prisma.paymentAllocation.findFirst({
      where: { saleId: completedSale.id },
      select: { paymentId: true },
    });
    expect(paymentAlloc).not.toBeNull();
    await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/accounting/postings/sale-payment/${paymentAlloc!.paymentId}`,
      )
      .set(headersA)
      .expect(201);

    // Financial consistency: Module 10 P&L == Module 12 Analytics Finance
    const pnlRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/reports/profit-loss`)
      .set(headersA)
      .expect(200);
    const finRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/finance?preset=THIS_FY`)
      .set(headersA)
      .expect(200);

    const pnlIncome = getData<{ totals: { totalIncome: number } }>(pnlRes)
      .totals.totalIncome;
    const finIncome = getData<{ summary: { accountingRevenue: number } }>(
      finRes,
    ).summary.accountingRevenue;
    expect(finIncome).toBe(pnlIncome);
    expect(finIncome).toBeGreaterThan(0);

    // Workflow 2: Stock Transfer Branch A -> Branch B (2 units) does NOT change accounting P&L
    const trfRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/transfers`)
      .set(headersA)
      .send({
        sourceBranchId: branchAId,
        destinationBranchId: branchBId,
        items: [{ variantId, requestedQuantity: '2' }],
        notes: 'Branch rebalancing',
      })
      .expect(201);
    const trfData = getData<{ id: string; items: Array<{ id: string }> }>(
      trfRes,
    );
    const trfId = trfData.id;
    const transferItemId = trfData.items[0].id;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/transfers/${trfId}/submit`)
      .set(headersA)
      .send({})
      .expect(200);
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/transfers/${trfId}/approve`)
      .set(headersA)
      .send({})
      .expect(200);
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/transfers/${trfId}/dispatch`)
      .set(headersA)
      .send({})
      .expect(200);

    const headersB = {
      ...headersA,
      [CONTEXT_HEADERS.BRANCH_ID]: branchBId,
    };
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/transfers/${trfId}/receive`)
      .set(headersB)
      .send({
        items: [
          {
            itemId: transferItemId,
            receivedQuantity: '2',
            damagedQuantity: '0',
          },
        ],
      })
      .expect(200);

    const pnlAfterTransfer = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/reports/profit-loss`)
      .set(headersA)
      .expect(200);
    expect(
      getData<{ totals: { totalIncome: number } }>(pnlAfterTransfer).totals
        .totalIncome,
    ).toBe(pnlIncome);

    // Safe EXPLAIN ANALYZE query check on Optica_test
    const explain = await prisma.$queryRawUnsafe<
      Array<{ 'QUERY PLAN': string }>
    >(
      `EXPLAIN ANALYZE SELECT id, sale_number, grand_total FROM sales WHERE organization_id = '${orgId}'::uuid`,
    );
    expect(explain.length).toBeGreaterThan(0);
  });
});
