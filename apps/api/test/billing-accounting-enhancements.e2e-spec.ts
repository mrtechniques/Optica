import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  OPTICA_PERMISSIONS,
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
  return (res.body as ApiSuccessResponse<T>).data;
}

describe('Module 07 + Module 10 Billing, Credit, Petty Cash & Shop Expenses (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let coaService: ChartOfAccountsService;
  let accountingReports: AccountingReportsService;

  const createdOrgIds: string[] = [];
  const createdUserEmails: string[] = [];

  async function registerOrg(suffix: string) {
    const email = `m0710.${suffix}.${uuid().slice(0, 6)}@optica.in`;
    createdUserEmails.push(email);
    const res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Owner',
        lastName: suffix,
        organizationName: `Optica Billing ${suffix}`,
        branchName: 'HQ Branch',
      })
      .expect(201);
    const payload = getData<{
      accessToken: string;
      user: { id: string };
      context: { organizationId: string; activeBranchId: string };
    }>(res);
    createdOrgIds.push(payload.context.organizationId);
    return {
      userId: payload.user.id,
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

  let tenantA: Awaited<ReturnType<typeof registerOrg>>;
  let tenantB: Awaited<ReturnType<typeof registerOrg>>;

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

    tenantA = await registerOrg('A');
    tenantB = await registerOrg('B');

    // Setup Accounting COA & open FY for Tenant A
    await coaService.setupAccounting(tenantA.organizationId, tenantA.userId, {
      financialYearStartMonth: 4,
    });
  });

  afterAll(async () => {
    if (prisma && createdOrgIds.length > 0) {
      await prisma.shopExpense.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.expenseCategory.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.pettyCashReconciliation.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.pettyCashTransaction.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.pettyCashFund.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.paymentAllocation.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salePayment.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesInvoice.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.sale.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.accountingPostingReference.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.accountingVoucher.deleteMany({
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

  it('handles split payments, cash change, additional charges, credit controls, collections, reversals, petty cash & shop expenses with balanced Module 10 accounting', async () => {
    // Seed product + variant + stock + customer
    const product = await prisma.product.create({
      data: {
        organizationId: tenantA.organizationId,
        productCode: `FR-${uuid().slice(0, 6)}`,
        name: 'Designer Frame D1',
        productType: 'SPECTACLE_FRAME',
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        organizationId: tenantA.organizationId,
        productId: product.id,
        sku: `DF-${uuid().slice(0, 6)}`,
        variantName: 'Gold 50mm',
        attributes: {},
        sellingPrice: 950,
      },
    });
    await prisma.branchInventory.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        variantId: variant.id,
        quantityOnHand: 20,
        availableQuantity: 20,
        averageUnitCost: 500,
        totalValuation: 10000,
      },
    });
    const customer = await prisma.customer.create({
      data: {
        organizationId: tenantA.organizationId,
        customerNumber: `CUST-${uuid().slice(0, 6)}`,
        firstName: 'Ravi',
        lastName: 'Sharma',
        displayName: 'Ravi Sharma',
        creditLimit: 1500,
        creditDays: 30,
      },
    });

    // 1. Anonymous credit sale MUST be rejected (400)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(authHeaders(tenantA))
      .send({
        allowCreditSale: true,
        items: [{ productId: product.id, variantId: variant.id, quantity: 1 }],
        payments: [{ paymentMethod: 'CASH', amount: 200 }],
      })
      .expect(400);

    // 2. Split payment (CASH + UPI + CARD) with Cash tendered > applied + Additional Charge
    // 950 + 50 delivery = 1000 total; UPI 500 + CARD 200 + CASH 300 (tendered 500 -> change 200)
    const splitRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(authHeaders(tenantA))
      .send({
        customerId: customer.id,
        additionalCharges: [
          { label: 'Express Delivery', amount: 50, taxable: false },
        ],
        items: [{ productId: product.id, variantId: variant.id, quantity: 1 }],
        payments: [
          { paymentMethod: 'UPI', amount: 500 },
          { paymentMethod: 'CARD', amount: 200 },
          { paymentMethod: 'CASH', amount: 300, tenderedAmount: 500 },
        ],
      })
      .expect(201);
    const splitSale = getData<{
      id: string;
      grandTotal: string;
      paidAmount: string;
      balanceDue: string;
      additionalChargeAmount: string;
      paymentAllocations: Array<{
        payment: {
          paymentMethod: string;
          amount: string;
          tenderedAmount: string | null;
          changeAmount: string;
        };
      }>;
    }>(splitRes);
    expect(Number(splitSale.grandTotal)).toBe(1000);
    expect(Number(splitSale.additionalChargeAmount)).toBe(50);
    expect(Number(splitSale.paidAmount)).toBe(1000);
    expect(Number(splitSale.balanceDue)).toBe(0);
    const cashPay = splitSale.paymentAllocations.find(
      (a) => a.payment.paymentMethod === 'CASH',
    )?.payment;
    expect(Number(cashPay?.amount)).toBe(300);
    expect(Number(cashPay?.tenderedAmount)).toBe(500);
    expect(Number(cashPay?.changeAmount)).toBe(200);

    // 3. Credit sale within limit (950 <= 1500) + Credit collection + Reversal
    const creditRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(authHeaders(tenantA))
      .send({
        customerId: customer.id,
        allowCreditSale: true,
        items: [{ productId: product.id, variantId: variant.id, quantity: 1 }],
        payments: [{ paymentMethod: 'CREDIT', amount: 950 }],
      })
      .expect(201);
    const creditSale = getData<{
      id: string;
      paidAmount: string;
      balanceDue: string;
    }>(creditRes);
    expect(Number(creditSale.paidAmount)).toBe(0);
    expect(Number(creditSale.balanceDue)).toBe(950);

    // Exceeding credit limit (950 + 950 = 1900 > 1500) without creditOverrideReason -> 400
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(authHeaders(tenantA))
      .send({
        customerId: customer.id,
        allowCreditSale: true,
        items: [{ productId: product.id, variantId: variant.id, quantity: 1 }],
        payments: [],
      })
      .expect(400);

    // Partial collection via /sales/credit/collect
    const colRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/credit/collect`)
      .set(authHeaders(tenantA))
      .send({
        customerId: customer.id,
        paymentMethod: 'UPI',
        amount: 400,
        idempotencyKey: `col-${uuid()}`,
      })
      .expect(201);
    const colPaymentId = getData<{ id: string }>(colRes).id;

    // Dashboard shows 550 outstanding
    const dashRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/credit/dashboard`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(
      getData<{ summary: { totalOutstandingCredit: number } }>(dashRes).summary
        .totalOutstandingCredit,
    ).toBe(550);

    // Reverse collection -> restores 950 balance
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/payments/${colPaymentId}/reverse`)
      .set(authHeaders(tenantA))
      .send({ reason: 'Cheque / UPI reversed' })
      .expect(201);

    const dashAfterRev = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/credit/dashboard`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(
      getData<{ summary: { totalOutstandingCredit: number } }>(dashAfterRev)
        .summary.totalOutstandingCredit,
    ).toBe(950);

    // 4. Petty Cash Fund: Create (5000) -> Expense (500) -> Insufficient Reject (5000) -> Replenish (2000) -> Reconcile (6400, shortage 100)
    const fundRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/petty-cash/fund`)
      .set(authHeaders(tenantA))
      .send({ openingBalance: 5000 })
      .expect(201);
    const fundId = getData<{ id: string }>(fundRes).id;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/petty-cash/funds/${fundId}/expense`)
      .set(authHeaders(tenantA))
      .send({
        amount: 500,
        description: 'Office Tea & Cleaning',
        payee: 'Vendor',
      })
      .expect(201);

    // Insufficient balance -> 400
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/petty-cash/funds/${fundId}/expense`)
      .set(authHeaders(tenantA))
      .send({ amount: 5000, description: 'Too large' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/petty-cash/funds/${fundId}/replenish`)
      .set(authHeaders(tenantA))
      .send({ amount: 2000, description: 'Weekly replenishment' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/petty-cash/funds/${fundId}/reconcile`)
      .set(authHeaders(tenantA))
      .send({ physicalCount: 6400, explanation: '100 shortage noted' })
      .expect(201);

    const fundSum = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/petty-cash/fund`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(
      getData<{ fund: { currentBalance: number } }>(fundSum).fund
        .currentBalance,
    ).toBe(6400);

    // 5. Shop Expenses: Categories -> Create -> Self-Approval Blocked for Non-Owner -> Approve & Pay -> Duplicate Pay Blocked
    const catsRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/expenses/categories`)
      .set(authHeaders(tenantA))
      .expect(200);
    const cats = getData<Array<{ id: string; code: string }>>(catsRes);
    const elecCat = cats.find((c) => c.code === 'ELECTRICITY')!;

    // Create a staff member to test separation of duties on approval
    const staffEmail = `staff.${uuid().slice(0, 6)}@optica.in`;
    createdUserEmails.push(staffEmail);
    const staffReg = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email: staffEmail,
        password: 'StrongPassword@123',
        firstName: 'Staff',
        lastName: 'Exp',
        organizationName: `TmpOrg ${uuid().slice(0, 6)}`,
        branchName: 'Tmp',
      })
      .expect(201);
    const staffData = getData<{
      accessToken: string;
      user: { id: string };
      context: { organizationId: string };
    }>(staffReg);
    createdOrgIds.push(staffData.context.organizationId);

    await prisma.organizationMembership.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: staffData.user.id,
        status: 'ACTIVE',
      },
    });
    const expRole = await prisma.role.create({
      data: {
        organizationId: tenantA.organizationId,
        code: `EXP_${uuid().slice(0, 6)}`,
        name: 'Expense Staff',
      },
    });
    await prisma.rolePermission.createMany({
      data: [
        OPTICA_PERMISSIONS.ACCOUNTING_VIEW_EXPENSES,
        OPTICA_PERMISSIONS.ACCOUNTING_CREATE_EXPENSES,
        OPTICA_PERMISSIONS.ACCOUNTING_APPROVE_EXPENSES,
      ].map((permissionKey) => ({ roleId: expRole.id, permissionKey })),
    });
    await prisma.userRole.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: staffData.user.id,
        roleId: expRole.id,
      },
    });
    await prisma.userBranch.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: staffData.user.id,
        branchId: tenantA.branchId,
      },
    });

    const staffHeaders = authHeaders({
      token: staffData.accessToken,
      organizationId: tenantA.organizationId,
      branchId: tenantA.branchId,
    });

    const expCreate = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/expenses`)
      .set(staffHeaders)
      .send({
        categoryId: elecCat.id,
        amount: 2000,
        expenseDate: new Date().toISOString().slice(0, 10),
        payee: 'BESCOM',
        paymentMethod: 'BANK_TRANSFER',
        description: 'Monthly electricity bill',
      })
      .expect(201);
    const expenseId = getData<{ id: string }>(expCreate).id;

    // Staff cannot self-approve their own expense -> 403
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/expenses/${expenseId}/decision`)
      .set(staffHeaders)
      .send({ approved: true })
      .expect(403);

    // Owner approves & pays
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/expenses/${expenseId}/decision`)
      .set(authHeaders(tenantA))
      .send({ approved: true })
      .expect(201);

    const paidExp = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/expenses/${expenseId}/pay`)
      .set(authHeaders(tenantA))
      .expect(201);
    expect(
      getData<{ approvalStatus: string; voucherId: string }>(paidExp)
        .approvalStatus,
    ).toBe('PAID');
    expect(getData<{ voucherId: string }>(paidExp).voucherId).toBeTruthy();

    // Duplicate pay -> 400
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/expenses/${expenseId}/pay`)
      .set(authHeaders(tenantA))
      .expect(400);

    // 6. Verify Trial Balance is balanced (Dr === Cr)
    const tb = await accountingReports.getTrialBalance(tenantA.organizationId, {
      toDate: new Date().toISOString().slice(0, 10),
    });
    expect(tb.totals.isBalanced).toBe(true);
    expect(tb.totals.closingDebit).toBe(tb.totals.closingCredit);

    // 7. Cross-tenant isolation: Tenant B cannot access Tenant A's expense or petty cash
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/expenses/${expenseId}/pay`)
      .set(authHeaders(tenantB))
      .expect(404);
  });
});
