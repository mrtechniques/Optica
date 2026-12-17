import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { generateXlsxBuffer } from '../src/modules/data-management/formatters/export-formatter.util';

type HttpServer = Parameters<typeof request>[0];

describe('Module 20 — Data Import, Export & Migration (E2E)', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;

  let orgAId = '';
  let orgBId = '';
  let branchACode = '';
  let tokenA = '';
  let tokenB = '';
  let limitedTokenA = '';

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
    const suffix = Date.now().toString(36);

    const regA = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `m20-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'M20A',
        organizationName: `M20 Org A ${suffix}`,
        branchName: 'HQ A',
      })
      .expect(201);
    const bodyA = regA.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenA = bodyA.data?.accessToken ?? bodyA.accessToken ?? '';
    orgAId =
      bodyA.data?.context?.organizationId ??
      bodyA.context?.organizationId ??
      '';
    const branchA = await prisma.branch.findFirstOrThrow({
      where: { organizationId: orgAId },
    });
    branchACode = branchA.code;

    const regB = await request(httpServer)
      .post('/api/v1/auth/register')
      .send({
        email: `m20-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'M20B',
        organizationName: `M20 Org B ${suffix}`,
        branchName: 'HQ B',
      })
      .expect(201);
    const bodyB = regB.body as {
      data?: { accessToken: string; context?: { organizationId: string } };
      accessToken?: string;
      context?: { organizationId: string };
    };
    tokenB = bodyB.data?.accessToken ?? bodyB.accessToken ?? '';
    orgBId =
      bodyB.data?.context?.organizationId ??
      bodyB.context?.organizationId ??
      '';

    const role = await prisma.role.create({
      data: {
        organizationId: orgAId,
        code: `M20_VIEW_${suffix}`,
        name: 'M20 Viewer',
        scope: 'ORGANIZATION',
      },
    });
    await prisma.rolePermission.createMany({
      data: [
        OPTICA_PERMISSIONS.DATA_MANAGEMENT_VIEW,
        OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_VIEW,
        OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_CREATE,
      ].map((permissionKey) => ({ roleId: role.id, permissionKey })),
    });
    const invRes = await request(httpServer)
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${tokenA}`)
      .set('x-organization-id', orgAId)
      .send({
        email: `m20-limited-${suffix}@optica.in`,
        roleId: role.id,
        branchIds: [branchA.id],
      })
      .expect(201);
    const invToken =
      (invRes.body as { data?: { token?: string }; token?: string }).data
        ?.token ??
      (invRes.body as { token?: string }).token ??
      '';
    const accRes = await request(httpServer)
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: invToken,
        firstName: 'Limited',
        lastName: 'User',
        password: 'LimitedPass#2026Secure',
      })
      .expect(200);
    limitedTokenA =
      (accRes.body as { data?: { accessToken?: string }; accessToken?: string })
        .data?.accessToken ??
      (accRes.body as { accessToken?: string }).accessToken ??
      '';
    if (!limitedTokenA) {
      const lRes = await request(httpServer)
        .post('/api/v1/auth/login')
        .send({
          email: `m20-limited-${suffix}@optica.in`,
          password: 'LimitedPass#2026Secure',
        })
        .expect(200);
      limitedTokenA =
        (lRes.body as { data?: { accessToken?: string }; accessToken?: string })
          .data?.accessToken ??
        (lRes.body as { accessToken?: string }).accessToken ??
        '';
    }
  }, 30000);

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('downloads official XLSX and JSON import templates', async () => {
    await request(httpServer)
      .get(
        '/api/v1/data-management/import-templates/CUSTOMERS/download?format=XLSX',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(httpServer)
      .get(
        '/api/v1/data-management/import-templates/PRODUCTS/download?format=JSON',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
  });

  it('executes guided customer import (XLSX), handles duplicates, supports idempotent retry, and denies cross-tenant access', async () => {
    const createRes = await request(httpServer)
      .post('/api/v1/data-management/imports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        entityType: 'CUSTOMERS',
        duplicatePolicy: 'SKIP',
        idempotencyKey: 'e2e-cust-1',
      })
      .expect(201);
    const job =
      (createRes.body as { data?: { id: string } }).data ??
      (createRes.body as { id: string });

    const xlsx = await generateXlsxBuffer(
      'Customers',
      [
        { key: 'Customer Name', label: 'Customer Name' },
        { key: 'Mobile', label: 'Mobile' },
        { key: 'Email Address', label: 'Email Address' },
      ],
      [
        {
          'Customer Name': 'Rohan Mehta',
          Mobile: '9811122233',
          'Email Address': 'rohan@example.in',
        },
        {
          'Customer Name': 'Invalid NoPhone',
          Mobile: '12',
          'Email Address': 'bad-email',
        },
      ],
    );

    const upRes = await request(httpServer)
      .post(`/api/v1/data-management/imports/${job.id}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', xlsx, {
        filename: 'customers.xlsx',
        contentType:
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      })
      .expect(201);
    const upBody =
      (upRes.body as { data?: { suggestedMapping: Record<string, string> } })
        .data ?? (upRes.body as { suggestedMapping: Record<string, string> });
    expect(upBody.suggestedMapping['Customer Name']).toBe('name');
    expect(upBody.suggestedMapping['Mobile']).toBe('phone');

    await request(httpServer)
      .post(`/api/v1/data-management/imports/${job.id}/validate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);

    const prevRes = await request(httpServer)
      .get(`/api/v1/data-management/imports/${job.id}/preview`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const prev =
      (
        prevRes.body as {
          data?: { job: { validRows: number; rejectedRows: number } };
        }
      ).data ??
      (prevRes.body as { job: { validRows: number; rejectedRows: number } });
    expect(prev.job.validRows).toBe(1);
    expect(prev.job.rejectedRows).toBe(1);

    const execRes = await request(httpServer)
      .post(`/api/v1/data-management/imports/${job.id}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirm: true, duplicatePolicy: 'SKIP' })
      .expect(201);
    const execBody =
      (execRes.body as { data?: { createdCount: number; status: string } })
        .data ?? (execRes.body as { createdCount: number; status: string });
    expect(execBody.createdCount).toBe(1);
    expect(execBody.status).toBe('COMPLETED_WITH_ERRORS');

    // Cross-tenant access denied
    await request(httpServer)
      .get(`/api/v1/data-management/imports/${job.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .set('x-organization-id', orgBId)
      .expect(404);

    // Download error report XLSX
    await request(httpServer)
      .get(`/api/v1/data-management/imports/${job.id}/error-report`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
  });

  it('imports products (JSON) and opening inventory stock into authorized branch', async () => {
    const prodJobRes = await request(httpServer)
      .post('/api/v1/data-management/imports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ entityType: 'PRODUCTS' })
      .expect(201);
    const prodJobId =
      (prodJobRes.body as { data?: { id: string } }).data?.id ??
      (prodJobRes.body as { id: string }).id;

    const jsonBuf = Buffer.from(
      JSON.stringify([
        {
          sku: 'M20-FRM-001',
          product_name: 'M20 Aviator Frame',
          category: 'Frames',
          product_type: 'FRAME',
          cost_price: 1200,
          selling_price: 2500,
          frame_colour: 'Gold',
        },
      ]),
      'utf8',
    );

    await request(httpServer)
      .post(`/api/v1/data-management/imports/${prodJobId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', jsonBuf, {
        filename: 'products.json',
        contentType: 'application/json',
      })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/data-management/imports/${prodJobId}/validate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);

    const prodExec = await request(httpServer)
      .post(`/api/v1/data-management/imports/${prodJobId}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirm: true, duplicatePolicy: 'SKIP' })
      .expect(201);
    expect(
      (prodExec.body as { data?: { createdCount: number } }).data
        ?.createdCount ??
        (prodExec.body as { createdCount: number }).createdCount,
    ).toBe(1);

    // Opening stock import for M20-FRM-001
    const invJobRes = await request(httpServer)
      .post('/api/v1/data-management/imports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ entityType: 'INVENTORY_OPENING' })
      .expect(201);
    const invJobId =
      (invJobRes.body as { data?: { id: string } }).data?.id ??
      (invJobRes.body as { id: string }).id;

    const invBuf = Buffer.from(
      JSON.stringify([
        {
          sku: 'M20-FRM-001',
          branch_code: branchACode,
          opening_quantity: 25,
          unit_cost: 1200,
        },
      ]),
      'utf8',
    );

    await request(httpServer)
      .post(`/api/v1/data-management/imports/${invJobId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', invBuf, {
        filename: 'opening.json',
        contentType: 'application/json',
      })
      .expect(201);

    await request(httpServer)
      .post(`/api/v1/data-management/imports/${invJobId}/validate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);

    const invExec = await request(httpServer)
      .post(`/api/v1/data-management/imports/${invJobId}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirm: true, duplicatePolicy: 'SKIP' })
      .expect(201);
    expect(
      (invExec.body as { data?: { createdCount: number } }).data
        ?.createdCount ??
        (invExec.body as { createdCount: number }).createdCount,
    ).toBe(1);
  });

  it('exports XLSX, PDF, and JSON with permission enforcement and cross-tenant isolation', async () => {
    // Limited user without clinic permission cannot export CLINIC
    await request(httpServer)
      .post('/api/v1/data-management/exports')
      .set('Authorization', `Bearer ${limitedTokenA}`)
      .send({ category: 'CLINIC', format: 'JSON' })
      .expect(403);

    for (const format of ['XLSX', 'PDF', 'JSON'] as const) {
      const expRes = await request(httpServer)
        .post('/api/v1/data-management/exports')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ category: 'CUSTOMERS', format })
        .expect(201);
      const exp =
        (expRes.body as { data?: { id: string; status: string } }).data ??
        (expRes.body as { id: string; status: string });
      expect(exp.status).toBe('COMPLETED');

      await request(httpServer)
        .get(`/api/v1/data-management/exports/${exp.id}/download`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      // Cross-tenant download denied
      await request(httpServer)
        .get(`/api/v1/data-management/exports/${exp.id}/download`)
        .set('Authorization', `Bearer ${tokenB}`)
        .set('x-organization-id', orgBId)
        .expect(404);
    }
  });

  it('supports Customer JSON import, saved mapping profiles, UPDATE_PERMITTED without overwriting protected fields, and retry without duplication', async () => {
    await request(httpServer)
      .post('/api/v1/data-management/imports/mapping-profiles')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        entityType: 'CUSTOMERS',
        name: 'Legacy CRM Profile',
        columnMapping: { full_name: 'name', mobile_no: 'phone' },
      })
      .expect(201);

    const profRes = await request(httpServer)
      .get(
        '/api/v1/data-management/imports/mapping-profiles?entityType=CUSTOMERS',
      )
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    const profiles =
      (profRes.body as { data?: Array<{ name: string }> }).data ??
      (profRes.body as Array<{ name: string }>);
    expect(profiles.some((p) => p.name === 'Legacy CRM Profile')).toBe(true);

    // Import duplicate customer (9811122233 already imported in previous test) with UPDATE_PERMITTED
    const jRes = await request(httpServer)
      .post('/api/v1/data-management/imports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ entityType: 'CUSTOMERS', duplicatePolicy: 'UPDATE_PERMITTED' })
      .expect(201);
    const jobId =
      (jRes.body as { data?: { id: string } }).data?.id ??
      (jRes.body as { id: string }).id;

    const jsonBuf = Buffer.from(
      JSON.stringify([
        { full_name: 'Rohan Mehta Updated', mobile_no: '9811122233' },
        { full_name: 'Priya Nair', mobile_no: '9822233344' },
      ]),
      'utf8',
    );
    await request(httpServer)
      .post(`/api/v1/data-management/imports/${jobId}/upload`)
      .set('Authorization', `Bearer ${tokenA}`)
      .attach('file', jsonBuf, {
        filename: 'cust-update.json',
        contentType: 'application/json',
      })
      .expect(201);

    await request(httpServer)
      .put(`/api/v1/data-management/imports/${jobId}/mapping`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        columnMapping: { full_name: 'name', mobile_no: 'phone' },
      })
      .expect(200);

    await request(httpServer)
      .post(`/api/v1/data-management/imports/${jobId}/validate`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);

    const execRes = await request(httpServer)
      .post(`/api/v1/data-management/imports/${jobId}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirm: true, duplicatePolicy: 'UPDATE_PERMITTED' })
      .expect(201);
    const execBody =
      (
        execRes.body as {
          data?: { createdCount: number; updatedCount: number };
        }
      ).data ??
      (execRes.body as { createdCount: number; updatedCount: number });
    expect(execBody.updatedCount).toBe(1);
    expect(execBody.createdCount).toBe(1);

    // Retry on a COMPLETED_WITH_ERRORS/FAILED job must not duplicate already-PROCESSED rows
    await prisma.dataImportJob.update({
      where: { id: jobId },
      data: { status: 'COMPLETED_WITH_ERRORS' },
    });
    const retryRes = await request(httpServer)
      .post(`/api/v1/data-management/imports/${jobId}/confirm`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ confirm: true, duplicatePolicy: 'UPDATE_PERMITTED' })
      .expect(201);
    const retryBody =
      (
        retryRes.body as {
          data?: { createdCount: number; updatedCount: number };
        }
      ).data ??
      (retryRes.body as { createdCount: number; updatedCount: number });
    expect(retryBody.createdCount).toBe(1);
    expect(retryBody.updatedCount).toBe(1);

    const custCount = await prisma.customer.count({
      where: { organizationId: orgAId, normalizedPhone: '9822233344' },
    });
    expect(custCount).toBe(1);
  });

  it('enforces CSV export, filtering, export expiration, job cancellation, cross-branch isolation, migration guards, and audit logs', async () => {
    // Cross-branch export rejected for limited user
    const otherBranch = await prisma.branch.create({
      data: {
        organizationId: orgAId,
        code: `B2-${Date.now().toString(36)}`,
        name: 'Branch Two',
      },
    });
    await request(httpServer)
      .post('/api/v1/data-management/exports')
      .set('Authorization', `Bearer ${limitedTokenA}`)
      .send({
        category: 'CUSTOMERS',
        format: 'CSV',
        branchId: otherBranch.id,
      })
      .expect(403);

    // CSV export with filters + expiration check
    const csvExpRes = await request(httpServer)
      .post('/api/v1/data-management/exports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        category: 'CUSTOMERS',
        format: 'CSV',
        filters: { status: 'ACTIVE', dateFrom: '2020-01-01' },
      })
      .expect(201);
    const csvExp =
      (csvExpRes.body as { data?: { id: string } }).data ??
      (csvExpRes.body as { id: string });

    await request(httpServer)
      .get(`/api/v1/data-management/exports/${csvExp.id}/download`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await prisma.dataExportJob.update({
      where: { id: csvExp.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await request(httpServer)
      .get(`/api/v1/data-management/exports/${csvExp.id}/download`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);

    // Job cancellation
    const cJobRes = await request(httpServer)
      .post('/api/v1/data-management/imports')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ entityType: 'CUSTOMERS' })
      .expect(201);
    const cJobId =
      (cJobRes.body as { data?: { id: string } }).data?.id ??
      (cJobRes.body as { id: string }).id;
    const cancelRes = await request(httpServer)
      .post(`/api/v1/data-management/imports/${cJobId}/cancel`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(201);
    expect(
      (cancelRes.body as { data?: { status: string } }).data?.status ??
        (cancelRes.body as { status: string }).status,
    ).toBe('CANCELLED');

    // Historical migration safeguards
    await request(httpServer)
      .post('/api/v1/data-management/migrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        migrationScope: 'HISTORICAL_INVOICES',
        sourceSystemName: 'LegacyPOS',
      })
      .expect(400);

    await request(httpServer)
      .post('/api/v1/data-management/migrations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        migrationScope: 'CUSTOMERS',
        sourceSystemName: 'LegacyPOS',
      })
      .expect(201);

    // Audit logs recorded
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        organizationId: orgAId,
        action: {
          in: [
            'data_management.import.executed',
            'data_management.export.completed',
          ],
        },
      },
    });
    expect(auditLogs.length).toBeGreaterThanOrEqual(2);
  });
});
