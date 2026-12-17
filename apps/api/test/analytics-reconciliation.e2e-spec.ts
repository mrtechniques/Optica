import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
import request, { Response } from 'supertest';
import type { App } from 'supertest/types';
import { randomUUID as uuid } from 'crypto';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { StructuredLoggerService } from '../src/common/logger/structured-logger.service';
import { PrismaService } from '../src/database/prisma.service';
import { ReportsService as AccountingReportsService } from '../src/modules/accounting/reports.service';

function getData<T>(res: Response): T {
  return (res.body as ApiSuccessResponse<T>).data;
}

describe('Module 12 Financial, Inventory, Export & Authorization Reconciliation (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let accountingReports: AccountingReportsService;
  const createdOrgIds: string[] = [];
  const createdUserEmails: string[] = [];

  async function registerOrg(suffix: string) {
    const email = `m12.recon.${suffix}.${uuid().slice(0, 6)}@optica.in`;
    createdUserEmails.push(email);
    const res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Recon',
        lastName: 'Owner',
        organizationName: `Optica Recon ${suffix}`,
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
  });

  afterAll(async () => {
    if (prisma && createdOrgIds.length > 0) {
      await prisma.paymentAllocation.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salePayment.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesReturn.deleteMany({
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
      await prisma.reportExportJob.deleteMany({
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

  it('reconciles sales, split payments, credit exposure, returns, cancelled exclusion, employee attribution, inventory ledger, filtered exports & permissions', async () => {
    // 1. Seed Branch 2 and Employee 2 (with formula-like name to test CSV injection protection)
    const branch2 = await prisma.branch.create({
      data: {
        organizationId: tenantA.organizationId,
        code: 'B2',
        name: 'South Branch',
        isActive: true,
      },
    });
    const emp2 = await prisma.user.create({
      data: {
        email: `emp2-${uuid().slice(0, 8)}@optica.test`,
        firstName: '=CMD|calc',
        lastName: 'Advisor',
        passwordHash: 'not-used',
        status: 'ACTIVE',
      },
    });
    await prisma.organizationMembership.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: emp2.id,
        status: 'ACTIVE',
      },
    });

    const now = new Date();
    // Sale 1 (emp1, branch1): 1000 gross, split payment 600 CASH + 400 UPI
    const sale1 = await prisma.sale.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        saleNumber: `S1-${uuid().slice(0, 6)}`,
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        subtotal: 1000,
        grandTotal: 1000,
        paidAmount: 1000,
        balanceDue: 0,
        createdById: tenantA.userId,
        createdAt: now,
      },
    });
    const payCash = await prisma.salePayment.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        paymentNumber: `P1-${uuid().slice(0, 6)}`,
        paymentMethod: 'CASH',
        status: 'RECORDED',
        amount: 600,
        paidAt: now,
        recordedById: tenantA.userId,
      },
    });
    const payUpi = await prisma.salePayment.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        paymentNumber: `P2-${uuid().slice(0, 6)}`,
        paymentMethod: 'UPI',
        status: 'RECORDED',
        amount: 400,
        paidAt: now,
        recordedById: tenantA.userId,
      },
    });
    await prisma.paymentAllocation.createMany({
      data: [
        {
          organizationId: tenantA.organizationId,
          paymentId: payCash.id,
          saleId: sale1.id,
          allocatedAmount: 600,
        },
        {
          organizationId: tenantA.organizationId,
          paymentId: payUpi.id,
          saleId: sale1.id,
          allocatedAmount: 400,
        },
      ],
    });

    // Sale 2 (emp1, branch1): 500 gross, partial payment 200 CARD, 300 credit balanceDue
    const sale2 = await prisma.sale.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        saleNumber: `S2-${uuid().slice(0, 6)}`,
        status: 'CONFIRMED',
        paymentStatus: 'PARTIAL',
        subtotal: 500,
        grandTotal: 500,
        paidAmount: 200,
        balanceDue: 300,
        createdById: tenantA.userId,
        createdAt: now,
      },
    });
    const payCard = await prisma.salePayment.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        paymentNumber: `P3-${uuid().slice(0, 6)}`,
        paymentMethod: 'CARD',
        status: 'RECORDED',
        amount: 200,
        paidAt: now,
        recordedById: tenantA.userId,
      },
    });
    await prisma.paymentAllocation.create({
      data: {
        organizationId: tenantA.organizationId,
        paymentId: payCard.id,
        saleId: sale2.id,
        allocatedAmount: 200,
      },
    });

    // SalesReturn on Sale 1: 150
    await prisma.salesReturn.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        saleId: sale1.id,
        returnNumber: `SR-${uuid().slice(0, 6)}`,
        status: 'COMPLETED',
        reason: 'CUSTOMER_CHANGED_MIND',
        totalReturnAmount: 150,
        refundedAmount: 150,
        createdAt: now,
      },
    });

    // Sale 3 (emp2, branch2): 800 pure credit sale (0 collected)
    await prisma.sale.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: branch2.id,
        saleNumber: `S3-${uuid().slice(0, 6)}`,
        status: 'CONFIRMED',
        paymentStatus: 'UNPAID',
        allowCreditSale: true,
        subtotal: 800,
        grandTotal: 800,
        paidAmount: 0,
        balanceDue: 800,
        createdById: emp2.id,
        createdAt: now,
      },
    });

    // Sale 4 (UNASSIGNED createdById=null, branch1): 400 BANK_TRANSFER
    const sale4 = await prisma.sale.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        saleNumber: `S4-${uuid().slice(0, 6)}`,
        status: 'COMPLETED',
        paymentStatus: 'PAID',
        subtotal: 400,
        grandTotal: 400,
        paidAmount: 400,
        balanceDue: 0,
        createdById: null,
        createdAt: now,
      },
    });
    const payBank = await prisma.salePayment.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        paymentNumber: `P4-${uuid().slice(0, 6)}`,
        paymentMethod: 'BANK_TRANSFER',
        status: 'RECORDED',
        amount: 400,
        paidAt: now,
      },
    });
    await prisma.paymentAllocation.create({
      data: {
        organizationId: tenantA.organizationId,
        paymentId: payBank.id,
        saleId: sale4.id,
        allocatedAmount: 400,
      },
    });

    // Sale 5 (CANCELLED): 999 - MUST be excluded
    await prisma.sale.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        saleNumber: `S5-${uuid().slice(0, 6)}`,
        status: 'CANCELLED',
        paymentStatus: 'UNPAID',
        subtotal: 999,
        grandTotal: 999,
        createdById: tenantA.userId,
        createdAt: now,
      },
    });

    // Verify Sales Report totals
    const salesRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/sales?preset=TODAY`)
      .set(authHeaders(tenantA))
      .expect(200);
    const salesData = getData<{
      summary: {
        salesCount: number;
        grossSales: number;
        totalReturns: number;
        netSalesAfterReturns: number;
        totalBalanceDue: number;
        totalCollectedPayments: number;
      };
      byPaymentMethod: Array<{ paymentMethod: string; amount: number }>;
    }>(salesRes);
    expect(salesData.summary.salesCount).toBe(4);
    expect(salesData.summary.grossSales).toBe(2700);
    expect(salesData.summary.totalReturns).toBe(150);
    expect(salesData.summary.netSalesAfterReturns).toBe(2550);
    expect(salesData.summary.totalBalanceDue).toBe(1100);
    expect(salesData.summary.totalCollectedPayments).toBe(1600);
    const pmMap = new Map(
      salesData.byPaymentMethod.map((p) => [p.paymentMethod, p.amount]),
    );
    expect(pmMap.get('CASH')).toBe(600);
    expect(pmMap.get('UPI')).toBe(400);
    expect(pmMap.get('CARD')).toBe(200);
    expect(pmMap.get('BANK_TRANSFER')).toBe(400);

    // Verify Employee Performance Report reconciliation
    const empRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/staff/performance?preset=TODAY`)
      .set(authHeaders(tenantA))
      .expect(200);
    const empData = getData<{
      totals: {
        totalGrossSales: number;
        totalReturns: number;
        totalNetSales: number;
        totalCollections: number;
        totalCreditDue: number;
      };
      items: Array<{
        employeeId: string;
        employeeName: string;
        grossSales: number;
        returnsAmount: number;
        netSales: number;
        collectionsTotal: number;
        cashCollected: number;
        upiCollected: number;
        cardCollected: number;
        bankTransferCollected: number;
        creditBalanceDue: number;
        contributionPct: number;
      }>;
    }>(empRes);
    expect(empData.totals.totalGrossSales).toBe(2700);
    expect(empData.totals.totalReturns).toBe(150);
    expect(empData.totals.totalNetSales).toBe(2550);
    expect(empData.totals.totalCollections).toBe(1600);
    expect(empData.totals.totalCreditDue).toBe(1100);

    const row1 = empData.items.find((i) => i.employeeId === tenantA.userId)!;
    expect(row1.grossSales).toBe(1500);
    expect(row1.returnsAmount).toBe(150);
    expect(row1.netSales).toBe(1350);
    expect(row1.collectionsTotal).toBe(1200);
    expect(row1.cashCollected).toBe(600);
    expect(row1.upiCollected).toBe(400);
    expect(row1.cardCollected).toBe(200);
    expect(row1.creditBalanceDue).toBe(300);
    expect(row1.contributionPct).toBe(52.94);

    const row2 = empData.items.find((i) => i.employeeId === emp2.id)!;
    expect(row2.grossSales).toBe(800);
    expect(row2.collectionsTotal).toBe(0);
    expect(row2.creditBalanceDue).toBe(800);

    const rowUnassigned = empData.items.find(
      (i) => i.employeeId === 'UNASSIGNED',
    )!;
    expect(rowUnassigned.grossSales).toBe(400);
    expect(rowUnassigned.bankTransferCollected).toBe(400);

    // Verify Branch Comparison totals
    const branchRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/branches?preset=TODAY`)
      .set(authHeaders(tenantA))
      .expect(200);
    const branchData = getData<{
      consolidated: { totalSales: number };
      branches: Array<{ branchId: string; salesAmount: number }>;
    }>(branchRes);
    expect(branchData.consolidated.totalSales).toBe(2700);
    expect(
      branchData.branches.find((b) => b.branchId === tenantA.branchId)
        ?.salesAmount,
    ).toBe(1900);
    expect(
      branchData.branches.find((b) => b.branchId === branch2.id)?.salesAmount,
    ).toBe(800);

    // Verify Accounting Reconciliation with Module 10
    const finRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/finance?preset=TODAY`)
      .set(authHeaders(tenantA))
      .expect(200);
    const finData = getData<{
      period?: unknown;
      summary: { accountingRevenue: number; netProfit: number };
    }>(finRes);
    const todayIso = new Date().toISOString().slice(0, 10);
    const m10Pnl = await accountingReports.getProfitAndLoss(
      tenantA.organizationId,
      { fromDate: todayIso, toDate: todayIso },
    );
    expect(finData.summary.accountingRevenue).toBe(m10Pnl.totals.totalIncome);
    expect(finData.summary.netProfit).toBe(m10Pnl.totals.netProfit);

    // 2. Inventory Ledger Reconciliation
    const prod = await prisma.product.create({
      data: {
        organizationId: tenantA.organizationId,
        productCode: `PRD-${uuid().slice(0, 6)}`,
        name: 'Titanium Frame T1',
        productType: 'SPECTACLE_FRAME',
      },
    });
    const variant = await prisma.productVariant.create({
      data: {
        organizationId: tenantA.organizationId,
        productId: prod.id,
        sku: `TIT-${uuid().slice(0, 6)}`,
        variantName: 'Black 52mm',
        attributes: {},
      },
    });
    await prisma.branchInventory.create({
      data: {
        organizationId: tenantA.organizationId,
        branchId: tenantA.branchId,
        variantId: variant.id,
        quantityOnHand: 10,
        availableQuantity: 10,
        averageUnitCost: 1200,
        totalValuation: 12000,
      },
    });
    await prisma.inventoryMovement.createMany({
      data: [
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'OPENING_STOCK',
          quantityChange: 10,
          quantityBefore: 0,
          quantityAfter: 10,
          unitCost: 1200,
          totalCost: 12000,
          reason: 'Opening stock',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'PURCHASE_RECEIPT',
          quantityChange: 5,
          quantityBefore: 10,
          quantityAfter: 15,
          unitCost: 1200,
          totalCost: 6000,
          reason: 'PO receipt',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'SALE',
          quantityChange: -3,
          quantityBefore: 15,
          quantityAfter: 12,
          unitCost: 1200,
          totalCost: 3600,
          reason: 'POS sale',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'SALE_RETURN',
          quantityChange: 1,
          quantityBefore: 12,
          quantityAfter: 13,
          unitCost: 1200,
          totalCost: 1200,
          reason: 'Customer return',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'PURCHASE_RETURN',
          quantityChange: -1,
          quantityBefore: 13,
          quantityAfter: 12,
          unitCost: 1200,
          totalCost: 1200,
          reason: 'Supplier return',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'STOCK_ADJUSTMENT',
          quantityChange: -2,
          quantityBefore: 12,
          quantityAfter: 10,
          unitCost: 1200,
          totalCost: 2400,
          reason: 'Damage adjustment',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'TRANSFER_OUT',
          quantityChange: -1,
          quantityBefore: 10,
          quantityAfter: 9,
          unitCost: 1200,
          totalCost: 1200,
          reason: 'Transfer out',
        },
        {
          organizationId: tenantA.organizationId,
          branchId: tenantA.branchId,
          variantId: variant.id,
          movementType: 'TRANSFER_IN',
          quantityChange: 1,
          quantityBefore: 9,
          quantityAfter: 10,
          unitCost: 1200,
          totalCost: 1200,
          reason: 'Transfer in',
        },
      ],
    });

    const invRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/inventory?preset=TODAY`)
      .set(authHeaders(tenantA))
      .expect(200);
    const invData = getData<{
      summary: {
        totalUnits: number;
        totalValuation: number;
        netMovementQuantity: number;
      };
    }>(invRes);
    expect(invData.summary.totalUnits).toBe(10);
    expect(invData.summary.totalValuation).toBe(12000);
    expect(invData.summary.netMovementQuantity).toBe(10);

    // 3. Filtered Export + CSV Formula-Injection Protection + Expiration
    const filteredCsv = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/exports`)
      .set(authHeaders(tenantA))
      .send({
        category: 'EMPLOYEE_PERFORMANCE',
        format: 'CSV',
        title: 'Filtered Emp2',
        filters: { preset: 'TODAY', employeeId: emp2.id },
      })
      .expect(201);
    const csvJobId = getData<{ id: string }>(filteredCsv).id;
    const csvJob = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${csvJobId}`)
      .set(authHeaders(tenantA))
      .expect(200);
    const csvContent = getData<{ content: string }>(csvJob).content;
    // Must contain only emp2 and formula-sanitized '=CMD|calc Advisor
    expect(csvContent).toContain("'=CMD|calc Advisor");
    expect(csvContent).not.toContain('UNASSIGNED');
    expect(csvContent).not.toContain(tenantA.userId);

    // Test 24h export expiration
    await prisma.reportExportJob.update({
      where: { id: csvJobId },
      data: { completedAt: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${csvJobId}`)
      .set(authHeaders(tenantA))
      .expect(410);

    // 4. Authorization, Branch Isolation, Clinical Export Gating & Module Gating
    const limEmail = `lim-${uuid().slice(0, 8)}@optica.in`;
    createdUserEmails.push(limEmail);
    const limReg = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email: limEmail,
        password: 'StrongPassword@123',
        firstName: 'Limited',
        lastName: 'Staff',
        organizationName: `LimTemp ${uuid().slice(0, 6)}`,
        branchName: 'Tmp',
      })
      .expect(201);
    const limRegData = getData<{
      accessToken: string;
      user: { id: string };
      context: { organizationId: string };
    }>(limReg);
    createdOrgIds.push(limRegData.context.organizationId);
    const limitedUser = limRegData.user;
    await prisma.organizationMembership.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: limitedUser.id,
        status: 'ACTIVE',
      },
    });
    const limRole = await prisma.role.create({
      data: {
        organizationId: tenantA.organizationId,
        code: `LIM_${uuid().slice(0, 6)}`,
        name: 'Limited Analytics',
      },
    });
    await prisma.rolePermission.createMany({
      data: [
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF,
        OPTICA_PERMISSIONS.ANALYTICS_EXPORT_REPORTS,
      ].map((permissionKey) => ({ roleId: limRole.id, permissionKey })),
    });
    await prisma.userRole.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: limitedUser.id,
        roleId: limRole.id,
      },
    });
    await prisma.userBranch.create({
      data: {
        organizationId: tenantA.organizationId,
        userId: limitedUser.id,
        branchId: tenantA.branchId,
      },
    });

    const limToken = limRegData.accessToken;

    const limitedHeaders = authHeaders({
      token: limToken,
      organizationId: tenantA.organizationId,
      branchId: tenantA.branchId,
    });

    // Unauthorized branch -> 403
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/sales?branchId=${branch2.id}`)
      .set(limitedHeaders)
      .expect(403);

    // Missing ANALYTICS_VIEW_CLINIC when exporting CLINIC -> 403
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/exports`)
      .set(limitedHeaders)
      .send({
        category: 'CLINIC',
        format: 'CSV',
        title: 'Unauthorized Clinic Export',
      })
      .expect(403);

    // Missing ANALYTICS_VIEW_STAFF_PERFORMANCE hides netSales
    const limStaffRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/staff/performance?preset=TODAY`)
      .set(limitedHeaders)
      .expect(200);
    const limStaffData = getData<{
      includePerformanceMetrics: boolean;
      items: Array<{ netSales: number }>;
    }>(limStaffRes);
    expect(limStaffData.includePerformanceMetrics).toBe(false);
    expect(limStaffData.items[0].netSales).toBe(0);

    // Cross-tenant isolation on Tenant B
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/sales?preset=TODAY`)
      .set(authHeaders(tenantB))
      .expect(200)
      .then((res) => {
        const d = getData<{ summary: { salesCount: number } }>(res);
        expect(d.summary.salesCount).toBe(0);
      });

    // Deactivate REPORTS module for Tenant B -> 403
    await prisma.moduleActivation.updateMany({
      where: {
        organizationId: tenantB.organizationId,
        moduleKey: OPTICA_MODULE_KEYS.REPORTS,
      },
      data: { isEnabled: false },
    });
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/sales?preset=TODAY`)
      .set(authHeaders(tenantB))
      .expect(403);
  });
});
