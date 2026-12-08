import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

type HttpServer = Parameters<typeof request>[0];

describe('Advanced Optical Tools (Module 18) E2E', () => {
  let app: INestApplication;
  let httpServer: HttpServer;
  let prisma: PrismaService;

  let orgAId = '';
  let branchAId = '';
  let staffAToken = '';
  let staffBToken = '';
  let spectacleOrderId = '';
  let savedHistoryId = '';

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
        email: `opt-owner-a-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'OptA',
        organizationName: `Optica Optical A ${suffix}`,
        branchName: 'Optical A HQ',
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
        email: `opt-owner-b-${suffix}@optica.in`,
        password: 'OwnerPass#2026Secure',
        firstName: 'Owner',
        lastName: 'OptB',
        organizationName: `Optica Optical B ${suffix}`,
        branchName: 'Optical B HQ',
      })
      .expect(201);
    const regBBody = regB.body as {
      data?: { accessToken: string };
      accessToken?: string;
    };
    staffBToken = regBBody.data?.accessToken ?? regBBody.accessToken ?? '';

    const customer = await prisma.customer.create({
      data: {
        organizationId: orgAId,
        createdBranchId: branchAId,
        customerNumber: `OPT-NUM-${suffix}`,
        firstName: 'Optical',
        lastName: 'Patient',
        displayName: 'Optical Test Patient',
      },
    });

    const userA = await prisma.user.findFirst({
      where: { email: `opt-owner-a-${suffix}@optica.in` },
    });

    const order = await prisma.spectacleOrder.create({
      data: {
        organizationId: orgAId,
        branchId: branchAId,
        orderNumber: `SO-OPT-${suffix}`,
        customerId: customer.id,
        createdById: userA!.id,
        orderType: 'FULL_SPECTACLE',
      },
    });
    spectacleOrderId = order.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects unauthenticated access to optical tools', async () => {
    await request(httpServer)
      .post('/api/v1/optical-tools/prescription/spherical-equivalent')
      .send({ od: { sphere: -2.0, cylinder: -1.0 } })
      .expect(401);
  });

  it('computes spherical equivalent, vertex distance, prism, and PD', async () => {
    const seRes = await request(httpServer)
      .post('/api/v1/optical-tools/prescription/spherical-equivalent')
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({ od: { sphere: -2.0, cylinder: -1.0 } })
      .expect(201);

    const seBody = seRes.body as {
      od: {
        isAssistanceOnly: boolean;
        output: { sphericalEquivalent: string };
      };
    };
    expect(seBody.od.isAssistanceOnly).toBe(true);
    expect(seBody.od.output.sphericalEquivalent).toBe('-2.50');

    const vtxRes = await request(httpServer)
      .post('/api/v1/optical-tools/vertex-distance')
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({
        sphere: -10.0,
        cylinder: 0,
        originalVertexMm: 12,
        targetVertexMm: 0,
      })
      .expect(201);

    const vtxBody = vtxRes.body as { output: { sphereExact: string } };
    expect(vtxBody.output.sphereExact).toBe('-8.93');

    const prismRes = await request(httpServer)
      .post('/api/v1/optical-tools/prism')
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({
        eye: 'OD',
        lensPower: 4.0,
        horizontalDecentrationMm: 5,
      })
      .expect(201);

    const prismBody = prismRes.body as {
      horizontal: { prismDiopters: string; baseDirection: string };
    };
    expect(prismBody.horizontal.prismDiopters).toBe('2.00');
    expect(prismBody.horizontal.baseDirection).toBe('BI');

    const pdRes = await request(httpServer)
      .post('/api/v1/optical-tools/pd')
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({
        aMm: 52,
        dblMm: 18,
        monoPdRightMm: 31.5,
        monoPdLeftMm: 31.5,
        edMm: 56,
      })
      .expect(201);

    const pdBody = pdRes.body as { minimumLensBlankSizeMm: string };
    expect(pdBody.minimumLensBlankSizeMm).toBe('63.00');
  });

  it('evaluates lens compatibility assistance', async () => {
    const res = await request(httpServer)
      .post('/api/v1/optical-tools/lens-compatibility/check')
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({
        sphere: -7.5,
        cylinder: -1.5,
        frameA: 52,
        frameDbl: 18,
        monoPdMm: 31.5,
      })
      .expect(201);

    const body = res.body as {
      isAssistanceOnly: boolean;
      compatibleOptions: unknown[];
      incompatibleOptions: unknown[];
    };
    expect(body.isAssistanceOnly).toBe(true);
    expect(Array.isArray(body.compatibleOptions)).toBe(true);
    expect(Array.isArray(body.incompatibleOptions)).toBe(true);
  });

  it('validates Module 09 spectacle order and surfaces blocking errors for missing progressive measurements', async () => {
    const res = await request(httpServer)
      .post(`/api/v1/optical-tools/orders/${spectacleOrderId}/validate`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .expect(201);

    const body = res.body as {
      orderId: string;
      isReadyForLabDispatch: boolean;
      blockingCount: number;
      findings: Array<{ severity: string }>;
    };
    expect(body.orderId).toBe(spectacleOrderId);
    expect(body.isReadyForLabDispatch).toBe(false);
    expect(body.blockingCount).toBeGreaterThan(0);
    expect(
      body.findings.some((finding) => finding.severity === 'BLOCKING_ERROR'),
    ).toBe(true);
  });

  it('saves calculation history, renders printable report, and isolates records across tenants', async () => {
    const saveRes = await request(httpServer)
      .post('/api/v1/optical-tools/history')
      .set('Authorization', `Bearer ${staffAToken}`)
      .send({
        calculationType: 'SPHERICAL_EQUIVALENT',
        formulaKey: 'SPHERICAL_EQUIVALENT',
        inputSnapshot: { sphere: -2.0, cylinder: -1.0 },
        outputSnapshot: { sphericalEquivalent: '-2.50' },
        spectacleOrderId,
      })
      .expect(201);

    const saveBody = saveRes.body as { id: string };
    savedHistoryId = saveBody.id;
    expect(savedHistoryId).toBeTruthy();

    const listRes = await request(httpServer)
      .get('/api/v1/optical-tools/history')
      .set('Authorization', `Bearer ${staffAToken}`)
      .expect(200);

    expect(
      (listRes.body as Array<{ id: string }>).some(
        (r) => r.id === savedHistoryId,
      ),
    ).toBe(true);

    const reportRes = await request(httpServer)
      .get(`/api/v1/optical-tools/history/${savedHistoryId}/report`)
      .set('Authorization', `Bearer ${staffAToken}`)
      .expect(200);

    expect(reportRes.text).toContain('SPHERICAL_EQUIVALENT');

    await request(httpServer)
      .get(`/api/v1/optical-tools/history/${savedHistoryId}`)
      .set('Authorization', `Bearer ${staffBToken}`)
      .expect(404);
  });

  it('lists seeded optical reference entries', async () => {
    const res = await request(httpServer)
      .get('/api/v1/optical-tools/reference')
      .set('Authorization', `Bearer ${staffAToken}`)
      .expect(200);

    const body = res.body as {
      entries: unknown[];
      formulas: unknown[];
    };
    expect(Array.isArray(body.entries)).toBe(true);
    expect(body.entries.length).toBeGreaterThan(0);
    expect(Array.isArray(body.formulas)).toBe(true);
    expect(body.formulas.length).toBeGreaterThan(0);
  });
});
