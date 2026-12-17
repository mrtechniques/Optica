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

describeIfDb('Module 12 Reports & Analytics (e2e)', () => {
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
      await prisma.scheduledReport.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.reportExportJob.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.savedReportExecution.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.savedReport.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.notification.deleteMany({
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
    const email = `analytics.e2e.${suffix}@optica.in`;
    createdUserEmails.push(email);
    const res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        email,
        password: 'StrongPassword@123',
        firstName: 'Analytics',
        lastName: 'Owner',
        organizationName: `Optica Analytics ${suffix}`,
        branchName: 'HQ Branch',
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

  it('serves all domain analytics, custom report builder, CSV/PDF exports, scheduled reports via Module 11 & tenant isolation', async () => {
    const suffix = Date.now().toString();
    const tenantA = await registerOrg(`a-${suffix}`);
    const tenantB = await registerOrg(`b-${suffix}`);

    // 1. Domain analytics endpoints
    const endpoints = [
      'executive?preset=LAST_30_DAYS',
      'pilot-operations',
      'sales?preset=LAST_30_DAYS',
      'inventory?preset=LAST_30_DAYS',
      'procurement?preset=LAST_30_DAYS',
      'clinic?preset=LAST_30_DAYS',
      'spectacle-orders?preset=LAST_30_DAYS',
      'customers?preset=LAST_30_DAYS',
      'finance?preset=THIS_FY',
      'branches?preset=LAST_30_DAYS',
      'staff?preset=LAST_30_DAYS',
    ];
    for (const ep of endpoints) {
      await request(app.getHttpServer())
        .get(`/${API_PREFIX}/analytics/${ep}`)
        .set(authHeaders(tenantA))
        .expect(200);
    }

    // 2. Custom report builder: reject disallowed column, then create & execute valid report
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/custom-reports`)
      .set(authHeaders(tenantA))
      .send({
        name: 'SQL Injection Attempt',
        category: 'SALES',
        configuration: { columns: ['password_hash'] },
      })
      .expect(400);

    const savedRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/custom-reports`)
      .set(authHeaders(tenantA))
      .send({
        name: 'Branch Performance Report',
        category: 'BRANCHES',
        isShared: true,
        configuration: {
          preset: 'LAST_30_DAYS',
          columns: ['code', 'name', 'salesAmount'],
        },
      })
      .expect(201);
    const savedReport = getData<{ id: string }>(savedRes);

    const execRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/custom-reports/${savedReport.id}/execute`)
      .set(authHeaders(tenantA))
      .expect(201);
    expect(getData<{ rowCount: number }>(execRes).rowCount).toBe(1);

    // 3. Export CSV & PDF
    const exportRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/exports`)
      .set(authHeaders(tenantA))
      .send({
        category: 'BRANCHES',
        format: 'CSV',
        title: 'Branch Export',
        filters: { preset: 'LAST_30_DAYS' },
      })
      .expect(201);
    const exportJob = getData<{ id: string }>(exportRes);

    const dlRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${exportJob.id}`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(getData<{ content: string }>(dlRes).content).toContain(
      'branchId,code,name',
    );

    // 4. Scheduled report + run via Module 11 Notifications + pause + delete
    const schedRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/scheduled-reports`)
      .set(authHeaders(tenantA))
      .send({
        name: 'Weekly Branch Digest',
        category: 'BRANCHES',
        format: 'CSV',
        frequency: 'WEEKLY',
        deliveryChannel: 'IN_APP',
      })
      .expect(201);
    const sched = getData<{ id: string }>(schedRes);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/scheduled-reports/${sched.id}/run`)
      .set(authHeaders(tenantA))
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/${API_PREFIX}/analytics/scheduled-reports/${sched.id}`)
      .set(authHeaders(tenantA))
      .send({ isPaused: true })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/${API_PREFIX}/analytics/scheduled-reports/${sched.id}`)
      .set(authHeaders(tenantA))
      .expect(200);

    // 5. Cross-tenant isolation: Tenant B cannot access Tenant A's saved report or export
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/custom-reports/${savedReport.id}`)
      .set(authHeaders(tenantB))
      .expect(404);
    await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${exportJob.id}`)
      .set(authHeaders(tenantB))
      .expect(404);

    // 6. Enhanced Module 12 endpoints: Employee Performance, Drill-down, Loyalty, Operational & Module 20 Exports
    const perfRes = await request(app.getHttpServer())
      .get(
        `/${API_PREFIX}/analytics/staff/performance?preset=THIS_MONTH&sortBy=netSales&sortOrder=desc`,
      )
      .set(authHeaders(tenantA))
      .expect(200);
    const perfData = getData<{
      includePerformanceMetrics: boolean;
      items: unknown[];
      totals: unknown;
    }>(perfRes);
    expect(perfData.includePerformanceMetrics).toBe(true);
    expect(Array.isArray(perfData.items)).toBe(true);
    expect(perfData.totals).toBeDefined();

    await request(app.getHttpServer())
      .get(
        `/${API_PREFIX}/analytics/staff/${tenantA.userId}/transactions?preset=THIS_MONTH`,
      )
      .set(authHeaders(tenantA))
      .expect(200);

    const loyaltyRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/loyalty?preset=THIS_MONTH`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(getData<{ sourceOfTruth: string }>(loyaltyRes).sourceOfTruth).toBe(
      'MODULE_18_LOYALTY_LEDGER',
    );

    const opRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/operational?preset=THIS_MONTH`)
      .set(authHeaders(tenantA))
      .expect(200);
    expect(
      getData<{ documentStorage: unknown }>(opRes).documentStorage,
    ).toBeDefined();

    await request(app.getHttpServer())
      .get(
        `/${API_PREFIX}/analytics/sales?preset=THIS_MONTH&groupBy=week&paymentMethod=CASH`,
      )
      .set(authHeaders(tenantA))
      .expect(200);

    // Module 20 XLSX, PDF, JSON exports + binary download
    const xlsxExp = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/exports`)
      .set(authHeaders(tenantA))
      .send({
        category: 'EMPLOYEE_PERFORMANCE',
        format: 'XLSX',
        title: 'Employee Perf XLSX',
        filters: { preset: 'THIS_MONTH' },
      })
      .expect(201);
    const xlsxId = getData<{ id: string }>(xlsxExp).id;
    const xlsxDl = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${xlsxId}/download`)
      .set(authHeaders(tenantA))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const xlsxBuf = xlsxDl.body as Buffer;
    expect(Buffer.isBuffer(xlsxBuf)).toBe(true);
    expect(xlsxBuf.subarray(0, 2).toString('utf8')).toBe('PK');

    const pdfExp = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/exports`)
      .set(authHeaders(tenantA))
      .send({
        category: 'SALES',
        format: 'PDF',
        title: 'Sales PDF',
        filters: { preset: 'THIS_MONTH' },
      })
      .expect(201);
    const pdfId = getData<{ id: string }>(pdfExp).id;
    const pdfDl = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${pdfId}/download`)
      .set(authHeaders(tenantA))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    const pdfBuf = pdfDl.body as Buffer;
    expect(pdfBuf.subarray(0, 8).toString('utf8')).toBe('%PDF-1.4');

    const jsonExp = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/analytics/exports`)
      .set(authHeaders(tenantA))
      .send({
        category: 'LOYALTY',
        format: 'JSON',
        title: 'Loyalty JSON',
        filters: { preset: 'THIS_MONTH' },
      })
      .expect(201);
    const jsonId = getData<{ id: string }>(jsonExp).id;
    const jsonJob = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/analytics/exports/${jsonId}`)
      .set(authHeaders(tenantA))
      .expect(200);
    const parsedJson = JSON.parse(
      getData<{ content: string }>(jsonJob).content,
    ) as { category: string; filters: unknown };
    expect(parsedJson.category).toBe('LOYALTY');
    expect(parsedJson.filters).toEqual({ preset: 'THIS_MONTH' });
  });
});
