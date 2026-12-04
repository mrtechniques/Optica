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

describeIfDb('Module 09 Spectacle Orders & Lab Management (e2e)', () => {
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
      await prisma.spectacleWarranty.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.spectacleRemake.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.spectacleDelivery.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.spectacleAssembly.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.spectacleQualityInspection.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.laboratoryOrder.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.spectacleOrder.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.opticalLaboratory.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.prescription.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.patient.deleteMany({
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

  it('executes spectacle order lifecycle, Rx snapshot, frame reservation/release, lab dispatch/receipt, QC failure/override, assembly, delivery, warranty, and remake', async () => {
    const ts = Date.now();
    const ownerEmail = `orders-owner-${ts}@optica.test`;
    createdUserEmails.push(ownerEmail);

    const regRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        firstName: 'Kiran',
        lastName: 'Desai',
        email: ownerEmail,
        password: 'Password@123',
        organizationName: `Optica Orders ${ts}`,
        branchName: 'Dispensing HQ',
      })
      .expect(201);

    const auth = getData<AuthPayload>(regRes);
    const orgId = auth.context!.organizationId;
    const branchId = auth.context!.activeBranchId!;
    createdOrgIds.push(orgId);

    const headers = {
      Authorization: `Bearer ${auth.accessToken}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: orgId,
      [CONTEXT_HEADERS.BRANCH_ID]: branchId,
    };

    // Create Frame Product + Opening Stock (3 units)
    const prodRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/products`)
      .set(headers)
      .send({
        productCode: `OFRM-${ts}`,
        name: 'Titan EyePlus Frame',
        productType: 'SPECTACLE_FRAME',
        inventoryUnit: 'PIECE',
        hsnCode: '9003',
        gstRate: '12.00',
        taxCategory: 'TAXABLE_GST',
        variants: [
          {
            sku: `TIT-${ts}`,
            variantName: 'Gunmetal 50mm',
            purchaseCost: '900.00',
            sellingPrice: '2500.00',
          },
        ],
      })
      .expect(201);
    const product = getData<{ id: string; variants: Array<{ id: string }> }>(
      prodRes,
    );
    const variantId = product.variants[0].id;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/inventory/opening-stock`)
      .set(headers)
      .send({ variantId, quantity: '3', unitCost: '900' })
      .expect(201);

    // Create Father (Customer/Payer) + Son (Wearer/Patient) + Issued Prescription
    const fatherRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(headers)
      .send({
        firstName: 'Mohammed',
        lastName: 'Ali',
        primaryPhone: '9820011223',
      })
      .expect(201);
    const fatherId = getData<{ id: string }>(fatherRes).id;

    const sonRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(headers)
      .send({
        firstName: 'Ahmed',
        lastName: 'Ali',
        primaryAccountHolderId: fatherId,
      })
      .expect(201);
    const sonId = getData<{ id: string }>(sonRes).id;

    const patRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/patients`)
      .set(headers)
      .send({ customerId: sonId, firstName: 'Ahmed', lastName: 'Ali' })
      .expect(201);
    const patientId = getData<{ id: string }>(patRes).id;

    const rxRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/prescriptions`)
      .set(headers)
      .send({
        patientId,
        items: [
          {
            eye: 'OD',
            sphere: '-2.00',
            cylinder: '-0.50',
            axis: 90,
            distancePd: '62',
          },
          {
            eye: 'OS',
            sphere: '-1.75',
            cylinder: '-0.25',
            axis: 85,
            distancePd: '62',
          },
        ],
      })
      .expect(201);
    const rxId = getData<{ id: string }>(rxRes).id;
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/clinic/prescriptions/${rxId}/issue`)
      .set(headers)
      .send({})
      .expect(201);

    // 1. Register Optical Laboratory
    const labRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/laboratories`)
      .set(headers)
      .send({
        name: 'Essilor Rx Lab',
        city: 'Mumbai',
        standardTurnaroundDays: 4,
      })
      .expect(201);
    const labId = getData<{ id: string }>(labRes).id;

    // 2. Create Order 1, reserve frame, then cancel to verify reservation release
    const ord1Res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders`)
      .set(headers)
      .send({
        customerId: fatherId,
        payerCustomerId: fatherId,
        wearerCustomerId: sonId,
        patientId,
        prescriptionId: rxId,
      })
      .expect(201);
    const ord1Id = getData<{ id: string }>(ord1Res).id;

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord1Id}/frame`)
      .set(headers)
      .send({
        productId: product.id,
        productVariantId: variantId,
        reserveStock: true,
      })
      .expect(201);

    let inv = await prisma.branchInventory.findUnique({
      where: { branchId_variantId: { branchId, variantId } },
    });
    expect(Number(inv!.reservedQuantity)).toBe(1);
    expect(Number(inv!.availableQuantity)).toBe(2);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord1Id}/cancel`)
      .set(headers)
      .send({})
      .expect(201);

    inv = await prisma.branchInventory.findUnique({
      where: { branchId_variantId: { branchId, variantId } },
    });
    expect(Number(inv!.reservedQuantity)).toBe(0);
    expect(Number(inv!.availableQuantity)).toBe(3);

    // 3. Create Order 2 with immutable Rx Snapshot, Frame, Lens & Measurements
    const ord2Res = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders`)
      .set(headers)
      .send({
        customerId: fatherId,
        payerCustomerId: fatherId,
        wearerCustomerId: sonId,
        patientId,
        prescriptionId: rxId,
      })
      .expect(201);
    const ord2 = getData<{
      id: string;
      orderNumber: string;
      prescriptionSnapshot: { prescriptionId: string };
    }>(ord2Res);
    expect(ord2.orderNumber).toMatch(/^ORD-/);
    expect(ord2.prescriptionSnapshot.prescriptionId).toBe(rxId);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/frame`)
      .set(headers)
      .send({
        productId: product.id,
        productVariantId: variantId,
        reserveStock: true,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/lenses`)
      .set(headers)
      .send({
        eye: 'OU',
        lensCategory: 'SINGLE_VISION',
        lensMaterial: 'Polycarbonate',
        refractiveIndex: '1.59',
        coating: 'Crizal',
        blueFilter: true,
        labId,
      })
      .expect(201);

    // Invalid PD rejected (400)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/measurements`)
      .set(headers)
      .send({
        eye: 'OU',
        measurementCode: 'BINOCULAR_PD',
        measurementValue: '12',
      })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/measurements`)
      .set(headers)
      .send({
        eye: 'OU',
        measurementCode: 'BINOCULAR_PD',
        measurementValue: '62',
      })
      .expect(201);

    // 4. Create Lab Order -> Dispatch -> Prevent Duplicate Dispatch -> Partial/Full Receive
    const loRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/lab-orders`)
      .set(headers)
      .send({ orderId: ord2.id, labId })
      .expect(201);
    const lo = getData<{ id: string; items: Array<{ id: string }> }>(loRes);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/lab-orders/${lo.id}/dispatch`)
      .set(headers)
      .send({})
      .expect(201);

    // Duplicate dispatch rejected (409)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/lab-orders/${lo.id}/dispatch`)
      .set(headers)
      .send({})
      .expect(409);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/lab-orders/${lo.id}/receive`)
      .set(headers)
      .send({
        items: [{ laboratoryOrderItemId: lo.items[0].id, receivedQuantity: 1 }],
      })
      .expect(201);

    // 5. Failed Quality Inspection blocks delivery -> Override -> Assembly -> Delivery -> Warranty
    const failQcRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/inspection`)
      .set(headers)
      .send({
        laboratoryOrderId: lo.id,
        overallStatus: 'FAILED',
        checkItems: [
          {
            checkCode: 'AXIS',
            checkLabel: 'Axis Check',
            expectedValue: '90',
            measuredValue: '93',
            status: 'FAIL',
          },
        ],
      })
      .expect(201);
    const qcId = getData<{ id: string }>(failQcRes).id;

    // Delivery blocked while QC failed (400)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/delivery`)
      .set(headers)
      .send({ deliveryMethod: 'STORE_COLLECTION' })
      .expect(400);

    await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/spectacle-orders/${ord2.id}/inspection/${qcId}/override`,
      )
      .set(headers)
      .send({ reason: 'Within clinical tolerance per optometrist' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/assembly`)
      .set(headers)
      .send({ fittingStatus: 'COMPLETED' })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/delivery`)
      .set(headers)
      .send({
        deliveryMethod: 'STORE_COLLECTION',
        receivedByName: 'Mohammed Ali',
      })
      .expect(201);

    // Duplicate delivery rejected (409)
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/delivery`)
      .set(headers)
      .send({ deliveryMethod: 'STORE_COLLECTION' })
      .expect(409);

    // Verify frame stock consumed (3 -> 2) and warranty created
    inv = await prisma.branchInventory.findUnique({
      where: { branchId_variantId: { branchId, variantId } },
    });
    expect(Number(inv!.quantityOnHand)).toBe(2);
    expect(Number(inv!.reservedQuantity)).toBe(0);

    const finalOrderRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/spectacle-orders/${ord2.id}`)
      .set(headers)
      .expect(200);
    const finalOrder = getData<{
      status: string;
      warranties: Array<{ status: string }>;
    }>(finalOrderRes);
    expect(finalOrder.status).toBe('DELIVERED');
    expect(finalOrder.warranties).toHaveLength(1);

    // 6. Remake Request + Approve
    const rmkRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/spectacle-orders/${ord2.id}/remakes`)
      .set(headers)
      .send({
        originalLaboratoryOrderId: lo.id,
        remakeReason: 'CUSTOMER_DISCOMFORT',
        responsibility: 'OPTICA',
      })
      .expect(201);
    const rmkId = getData<{ id: string }>(rmkRes).id;

    const appRmkRes = await request(app.getHttpServer())
      .post(
        `/${API_PREFIX}/spectacle-orders/${ord2.id}/remakes/${rmkId}/approve`,
      )
      .set(headers)
      .send({})
      .expect(201);
    expect(getData<{ status: string }>(appRmkRes).status).toBe('APPROVED');
  });
});
