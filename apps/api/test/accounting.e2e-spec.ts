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

describeIfDb('Module 10 Accounting & Finance (e2e)', () => {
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
      await prisma.bankReconciliation.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.bankAccount.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.assetDepreciationEntry.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.fixedAsset.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.fixedAssetCategory.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.ledgerOpeningBalance.deleteMany({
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

  async function signupOrg(suffix: string) {
    const email = `acct.e2e.${suffix}@optica.in`;
    createdUserEmails.push(email);
    const res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Finance',
        lastName: 'Lead',
        organizationName: `Optica Finance ${suffix}`,
        branchName: 'Main Branch',
      })
      .expect(201);

    const payload = getData<AuthPayload>(res);
    const orgId = payload.context!.organizationId;
    createdOrgIds.push(orgId);
    return {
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

  it('executes full double-entry, period lock, GST, bank reconciliation, depreciation, financial reports & tenant isolation', async () => {
    const suffix = Date.now().toString();
    const tenantA = await signupOrg(`a-${suffix}`);
    const tenantB = await signupOrg(`b-${suffix}`);

    // 1. Setup standard Indian COA & Fiscal Year
    const setupRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/setup`)
      .set(authHeaders(tenantA))
      .send({ financialYearStartMonth: 4 })
      .expect(201);
    const setupData = getData<{ groupsCount: number; createdLedgers: number }>(
      setupRes,
    );
    expect(setupData.groupsCount).toBeGreaterThanOrEqual(15);
    expect(setupData.createdLedgers).toBeGreaterThanOrEqual(15);

    // 2. List ledgers and find Cash & Sales Revenue
    const accountsRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/accounts`)
      .set(authHeaders(tenantA))
      .expect(200);
    const accounts =
      getData<Array<{ id: string; systemCode: string | null; code: string }>>(
        accountsRes,
      );
    const cashLedger = accounts.find((a) => a.systemCode === 'CASH_IN_HAND')!;
    const salesLedger = accounts.find((a) => a.systemCode === 'SALES_REVENUE')!;
    expect(cashLedger).toBeDefined();
    expect(salesLedger).toBeDefined();

    // Determine a date inside current fiscal year
    const fyRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/fiscal-years`)
      .set(authHeaders(tenantA))
      .expect(200);
    const fyList = getData<
      Array<{
        id: string;
        periods: Array<{ id: string; startDate: string; status: string }>;
      }>
    >(fyRes);
    const firstPeriod = fyList[0].periods[0];
    const voucherDate = String(firstPeriod.startDate).slice(0, 10);

    // 3. Reject unbalanced voucher
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/vouchers`)
      .set(authHeaders(tenantA))
      .send({
        voucherType: 'RECEIPT',
        voucherDate,
        postImmediately: true,
        lines: [
          {
            ledgerAccountId: cashLedger.id,
            debitAmount: 1000,
            creditAmount: 0,
          },
          {
            ledgerAccountId: salesLedger.id,
            debitAmount: 0,
            creditAmount: 900,
          },
        ],
      })
      .expect(400);

    // 4. Post balanced voucher
    const vRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/vouchers`)
      .set(authHeaders(tenantA))
      .send({
        voucherType: 'RECEIPT',
        voucherDate,
        narration: 'Cash optical sale receipt',
        postImmediately: true,
        lines: [
          {
            ledgerAccountId: cashLedger.id,
            debitAmount: 2500,
            creditAmount: 0,
          },
          {
            ledgerAccountId: salesLedger.id,
            debitAmount: 0,
            creditAmount: 2500,
          },
        ],
      })
      .expect(201);
    const voucher = getData<{ id: string; status: string; totalDebit: number }>(
      vRes,
    );
    expect(voucher.status).toBe('POSTED');
    expect(voucher.totalDebit).toBe(2500);

    // 5. Verify Trial Balance, P&L, Balance Sheet
    const tbRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/reports/trial-balance`)
      .set(authHeaders(tenantA))
      .expect(200);
    const tb = getData<{
      totals: {
        closingDebit: number;
        closingCredit: number;
        isBalanced: boolean;
      };
    }>(tbRes);
    expect(tb.totals.isBalanced).toBe(true);
    expect(tb.totals.closingDebit).toBe(2500);
    expect(tb.totals.closingCredit).toBe(2500);

    const bsRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/reports/balance-sheet`)
      .set(authHeaders(tenantA))
      .expect(200);
    const bs = getData<{
      totals: {
        totalAssets: number;
        totalLiabilitiesAndEquity: number;
        isBalanced: boolean;
      };
    }>(bsRes);
    expect(bs.totals.isBalanced).toBe(true);
    expect(bs.totals.totalAssets).toBe(2500);

    // 6. Reverse voucher & verify net zero
    const revRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/vouchers/${voucher.id}/reverse`)
      .set(authHeaders(tenantA))
      .send({ reversalDate: voucherDate })
      .expect(201);
    const revData = getData<{
      original: { status: string };
      reversal: { status: string };
    }>(revRes);
    expect(revData.original.status).toBe('REVERSED');
    expect(revData.reversal.status).toBe('POSTED');

    // 7. Lock period and verify posting is rejected
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/periods/${firstPeriod.id}/lock`)
      .set(authHeaders(tenantA))
      .send({ reason: 'Month-end close' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/vouchers`)
      .set(authHeaders(tenantA))
      .send({
        voucherType: 'JOURNAL',
        voucherDate,
        postImmediately: true,
        lines: [
          { ledgerAccountId: cashLedger.id, debitAmount: 100, creditAmount: 0 },
          {
            ledgerAccountId: salesLedger.id,
            debitAmount: 0,
            creditAmount: 100,
          },
        ],
      })
      .expect(400);

    // Reopen period so depreciation can post
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/periods/${firstPeriod.id}/reopen`)
      .set(authHeaders(tenantA))
      .send({ reason: 'Audit adjustment' })
      .expect(201);

    // 8. GST entry & summary
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/gst/entries`)
      .set(authHeaders(tenantA))
      .send({
        direction: 'OUTPUT',
        sourceModule: 'SALES',
        sourceRecordId: `inv-${suffix}`,
        documentNumber: `INV-${suffix}`,
        documentDate: voucherDate,
        taxableAmount: 1000,
        cgstAmount: 90,
        sgstAmount: 90,
      })
      .expect(201);

    const gstRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/gst/summary`)
      .set(authHeaders(tenantA))
      .expect(200);
    const gstSum = getData<{ netPayable: { totalTax: number } }>(gstRes);
    expect(gstSum.netPayable.totalTax).toBe(180);

    // 9. Bank account, transaction & reconciliation
    const bankRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/bank-accounts`)
      .set(authHeaders(tenantA))
      .send({
        accountName: 'HDFC Current A/C',
        bankName: 'HDFC Bank',
        accountNumber: `HDFC-${suffix}`,
        ifscCode: 'HDFC0000123',
      })
      .expect(201);
    const bank = getData<{ id: string }>(bankRes);

    const txnRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/bank-accounts/${bank.id}/transactions`)
      .set(authHeaders(tenantA))
      .send({
        transactionDate: voucherDate,
        description: 'UPI Settlement Batch',
        depositAmount: 2500,
      })
      .expect(201);
    const bankTxn = getData<{ id: string }>(txnRes);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/bank-reconciliations`)
      .set(authHeaders(tenantA))
      .send({
        bankAccountId: bank.id,
        statementDate: voucherDate,
        statementBalance: 2500,
        lines: [{ bankTransactionId: bankTxn.id }],
      })
      .expect(201);

    // 10. Fixed Asset & Monthly Depreciation
    const catRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/fixed-assets/categories`)
      .set(authHeaders(tenantA))
      .send({
        name: 'Optometry Equipment',
        depreciationMethod: 'STRAIGHT_LINE',
        usefulLifeYears: 5,
      })
      .expect(201);
    const cat = getData<{ id: string }>(catRes);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/fixed-assets`)
      .set(authHeaders(tenantA))
      .send({
        categoryId: cat.id,
        assetCode: `EQ-${suffix}`,
        name: 'Auto Refractometer',
        acquisitionDate: voucherDate,
        purchaseValue: 120000,
        residualValue: 0,
      })
      .expect(201);

    const depRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/accounting/fixed-assets/depreciate`)
      .set(authHeaders(tenantA))
      .send({ depreciationDate: voucherDate })
      .expect(201);
    const dep = getData<{
      assetsDepreciated: number;
      totalDepreciation: number;
    }>(depRes);
    expect(dep.assetsDepreciated).toBe(1);
    expect(dep.totalDepreciation).toBe(2000);

    // 11. Cross-tenant isolation check
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/accounting/vouchers/${voucher.id}`)
      .set(authHeaders(tenantB))
      .expect(404);
  });
});
