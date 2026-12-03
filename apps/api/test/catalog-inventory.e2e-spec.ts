import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import {
  API_PREFIX,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import cookieParser from 'cookie-parser';
import request from 'supertest';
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

describeIfDb('Module 05 Product Catalogue & Optical Inventory (e2e)', () => {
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
    if (prisma) {
      if (createdOrgIds.length > 0) {
        await prisma.stockTransfer.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.stockAdjustment.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.inventoryMovement.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.inventoryBatch.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.branchInventory.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.branchProductPrice.deleteMany({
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
      if (createdUserEmails.length > 0) {
        await prisma.user.deleteMany({
          where: { email: { in: createdUserEmails } },
        });
      }
    }
    if (app) {
      await app.close();
    }
  });

  it('verifies full catalog, optical specifications, concurrent stock locking, WAC valuation, transfer lifecycle, batch expiry blocks, CSV import/export, and multi-tenant/branch isolation', async () => {
    const suffix = Date.now();
    const ownerAEmail = `cat-owner-a-${suffix}@optica-test.in`;
    const ownerBEmail = `cat-owner-b-${suffix}@optica-test.in`;
    const staffEmail = `cat-staff-${suffix}@optica-test.in`;
    createdUserEmails.push(ownerAEmail, ownerBEmail, staffEmail);

    // 1. Register Org A (Moodbidri HQ) and Org B (Mumbai HQ)
    const regARes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Amina',
        lastName: 'Kareem',
        email: ownerAEmail,
        password: 'StrongPassword#2026',
        organizationName: `Optica Vision ${suffix}`,
        branchName: 'Moodbidri HQ',
      })
      .expect(201);

    const regA = (regARes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgAId = regA.context!.organizationId;
    const branchMoodbidriId = regA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    const regBRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Other',
        lastName: 'Owner',
        email: ownerBEmail,
        password: 'StrongPassword#2026',
        organizationName: `Other Vision ${suffix}`,
        branchName: 'Mumbai HQ',
      })
      .expect(201);

    const regB = (regBRes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgBId = regB.context!.organizationId;
    const branchOrgBId = regB.context!.activeBranchId!;
    createdOrgIds.push(orgBId);

    // Create second active branch (Mangalore) + third inactive branch (Udupi) in Org A
    const mangaloreRes = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'MNG',
        name: 'Mangalore',
        branchType: 'RETAIL_AND_CLINIC',
        city: 'Mangalore',
        state: 'Karnataka',
      })
      .expect(201);
    const branchMangaloreId = (
      mangaloreRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const udupiRes = await request(app.getHttpServer())
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'UDP',
        name: 'Udupi',
        branchType: 'RETAIL',
        city: 'Udupi',
        state: 'Karnataka',
      })
      .expect(201);
    const branchUdupiId = (udupiRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/branches/${branchUdupiId}/status`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isActive: false })
      .expect(200);

    // 2. Categories, Manufacturer, Brand
    await request(app.getHttpServer())
      .post('/api/v1/product-categories/seed-defaults')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    const categoriesRes = await request(app.getHttpServer())
      .get('/api/v1/product-categories')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const categories = (
      categoriesRes.body as ApiSuccessResponse<
        Array<{ id: string; code: string }>
      >
    ).data;
    expect(categories.length).toBeGreaterThanOrEqual(4);

    const mfgRes = await request(app.getHttpServer())
      .post('/api/v1/manufacturers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'LUX',
        name: 'EssilorLuxottica',
        countryOfOrigin: 'Italy',
      })
      .expect(201);
    const mfgId = (mfgRes.body as ApiSuccessResponse<{ id: string }>).data.id;

    const brandRes = await request(app.getHttpServer())
      .post('/api/v1/brands')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'RAYBAN',
        name: 'Ray-Ban',
        manufacturerId: mfgId,
      })
      .expect(201);
    const brandId = (brandRes.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    // 3. Optical product creation with multiple variants & type-specific specs
    // Reject invalid optical spec
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        name: 'Broken Spec Frame',
        productType: 'SPECTACLE_FRAME',
        specifications: { unknownOpticalKey: 'INVALID', bridgeWidthMm: -5 },
        variants: [
          {
            variantName: 'Black',
            purchaseCost: '1000.00',
            sellingPrice: '2000.00',
          },
        ],
      })
      .expect(400);

    const frameRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        name: 'Ray-Ban Aviator RB3025',
        productType: 'SPECTACLE_FRAME',
        categoryId: categories[0].id,
        brandId,
        manufacturerId: mfgId,
        modelNumber: 'RB3025',
        inventoryUnit: 'PIECE',
        hsnCode: '90031900',
        gstRate: '12.00',
        taxCategory: 'TAXABLE_GST',
        specifications: {
          frameType: 'FULL_RIM',
          frameMaterial: 'Metal',
          frameShape: 'Aviator',
          genderCategory: 'UNISEX',
          lensWidthMm: 58,
          bridgeWidthMm: 14,
          templeLengthMm: 135,
          frameColor: 'Gold',
        },
        variants: [
          {
            sku: 'RB3025-GLD-58',
            barcode: '890123456001',
            variantName: 'Gold / 58-14-135',
            purchaseCost: '3000.00',
            sellingPrice: '6990.00',
            mrp: '7490.00',
          },
          {
            sku: 'RB3025-BLK-55',
            barcode: '890123456002',
            variantName: 'Matte Black / 55-14-135',
            purchaseCost: '3000.00',
            sellingPrice: '6790.00',
            mrp: '7290.00',
          },
        ],
      })
      .expect(201);

    const frameProduct = (
      frameRes.body as ApiSuccessResponse<{
        id: string;
        productCode: string;
        variants: Array<{ id: string; sku: string }>;
      }>
    ).data;
    expect(frameProduct.productCode).toBe('PRD-000001');
    const goldVariantId = frameProduct.variants[0].id;
    const blackVariantId = frameProduct.variants[1].id;

    // Duplicate SKU rejected
    await request(app.getHttpServer())
      .post(`/api/v1/products/${frameProduct.id}/variants`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        sku: 'RB3025-GLD-58',
        variantName: 'Dup Gold',
        purchaseCost: '1000.00',
        sellingPrice: '2000.00',
      })
      .expect(409);

    // Search by SKU & barcode
    const searchRes = await request(app.getHttpServer())
      .get('/api/v1/products/search?q=890123456001')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (searchRes.body as ApiSuccessResponse<{ items: Array<{ id: string }> }>)
        .data.items[0].id,
    ).toBe(frameProduct.id);

    // Branch Price Override & Effective Price resolution
    await request(app.getHttpServer())
      .put(`/api/v1/products/variants/${goldVariantId}/branch-price`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .send({
        branchId: branchMangaloreId,
        sellingPrice: '7190.00',
        mrp: '7490.00',
      })
      .expect(200);

    const prodInMngRes = await request(app.getHttpServer())
      .get(`/api/v1/products/${frameProduct.id}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .expect(200);
    const prodInMng = (
      prodInMngRes.body as ApiSuccessResponse<{
        variants: Array<{ effectiveSellingPrice?: string }>;
      }>
    ).data;
    expect(Number(prodInMng.variants[0].effectiveSellingPrice)).toBe(7190);

    // 4. Opening stock, WAC calculation, & concurrent stock locking
    await request(app.getHttpServer())
      .post('/api/v1/inventory/opening-stock')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        branchId: branchMoodbidriId,
        variantId: goldVariantId,
        quantity: '10',
        unitCost: '1000.00',
        minimumStock: '2',
        reorderLevel: '4',
      })
      .expect(201);

    // Increase by 10 at 2000.00 -> WAC should become 1500.00 across 20 units (valuation 30000.00)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        branchId: branchMoodbidriId,
        variantId: goldVariantId,
        adjustmentType: 'INCREASE',
        quantity: '10',
        unitCost: '2000.00',
        reason: 'Second batch valuation check',
      })
      .expect(201);

    // Concurrent updates via PostgreSQL row locking (5 x -1 concurrent deductions)
    const concurrentReqs = Array.from({ length: 5 }, (_, idx) =>
      request(app.getHttpServer())
        .post('/api/v1/inventory/adjustments')
        .set('Authorization', `Bearer ${regA.accessToken}`)
        .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
        .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
        .send({
          branchId: branchMoodbidriId,
          variantId: goldVariantId,
          adjustmentType: 'DECREASE',
          quantity: '1',
          reason: `Concurrent decrement #${idx + 1}`,
        }),
    );
    const concurrentResults = await Promise.all(concurrentReqs);
    for (const r of concurrentResults) {
      expect(r.status).toBe(201);
    }

    // Attempt negative stock deduction -> must reject 400
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        branchId: branchMoodbidriId,
        variantId: goldVariantId,
        adjustmentType: 'DECREASE',
        quantity: '50',
        reason: 'Oversell check',
      })
      .expect(400);

    // Remaining stock in Moodbidri: 15 units @ WAC 1500.00 = 22500.00
    const valuationBeforeTransfer = await request(app.getHttpServer())
      .get('/api/v1/inventory/valuation')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (
        valuationBeforeTransfer.body as ApiSuccessResponse<{
          organizationTotalUnits: string;
          organizationTotalValuation: string;
        }>
      ).data.organizationTotalUnits,
    ).toBe('15');
    expect(
      Number(
        (
          valuationBeforeTransfer.body as ApiSuccessResponse<{
            organizationTotalValuation: string;
          }>
        ).data.organizationTotalValuation,
      ),
    ).toBe(22500);

    // 5. Transfer lifecycle (Moodbidri -> Mangalore), validation & double-receipt block
    // Same branch rejected
    await request(app.getHttpServer())
      .post('/api/v1/inventory/transfers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        sourceBranchId: branchMoodbidriId,
        destinationBranchId: branchMoodbidriId,
        items: [{ variantId: goldVariantId, requestedQuantity: '2' }],
      })
      .expect(400);

    // Inactive destination branch rejected
    await request(app.getHttpServer())
      .post('/api/v1/inventory/transfers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        sourceBranchId: branchMoodbidriId,
        destinationBranchId: branchUdupiId,
        items: [{ variantId: goldVariantId, requestedQuantity: '2' }],
      })
      .expect(400);

    const createTrfRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/transfers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        sourceBranchId: branchMoodbidriId,
        destinationBranchId: branchMangaloreId,
        notes: 'Branch replenishment',
        items: [{ variantId: goldVariantId, requestedQuantity: '5' }],
      })
      .expect(201);

    const transfer = (
      createTrfRes.body as ApiSuccessResponse<{
        id: string;
        transferNumber: string;
        items: Array<{ id: string }>;
      }>
    ).data;
    expect(transfer.transferNumber).toBe('TRF-000001');
    const transferItemId = transfer.items[0].id;

    await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${transfer.id}/submit`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${transfer.id}/approve`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${transfer.id}/dispatch`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    // Partial receive (3 received, 0 damaged -> PARTIALLY_RECEIVED)
    const partialRes = await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${transfer.id}/receive`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .send({
        items: [
          {
            itemId: transferItemId,
            receivedQuantity: '3',
            damagedQuantity: '0',
          },
        ],
      })
      .expect(200);
    expect(
      (partialRes.body as ApiSuccessResponse<{ status: string }>).data.status,
    ).toBe('PARTIALLY_RECEIVED');

    // Final receive (2 remaining -> RECEIVED)
    const finalRes = await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${transfer.id}/receive`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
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
    expect(
      (finalRes.body as ApiSuccessResponse<{ status: string }>).data.status,
    ).toBe('RECEIVED');

    // Duplicate receive after RECEIVED rejected (409)
    await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${transfer.id}/receive`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMangaloreId)
      .send({
        items: [{ itemId: transferItemId, receivedQuantity: '1' }],
      })
      .expect(409);

    // Verify Moodbidri has 10 units and Mangalore has 5 units, total org units = 15
    const valuationAfterTransfer = await request(app.getHttpServer())
      .get('/api/v1/inventory/valuation')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const valData = (
      valuationAfterTransfer.body as ApiSuccessResponse<{
        organizationTotalUnits: string;
        branches: Array<{ branch: { code: string }; totalUnits: string }>;
      }>
    ).data;
    expect(valData.organizationTotalUnits).toBe('15');
    expect(
      valData.branches.find((b) => b.branch.code === 'MNG')?.totalUnits,
    ).toBe('5');

    // 6. Contact lens batch + expiry restriction
    const clProductRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        name: 'Acuvue Oasys Monthly',
        productType: 'CONTACT_LENS',
        inventoryUnit: 'BOX',
        requiresBatchTracking: true,
        requiresExpiryTracking: true,
        specifications: {
          replacementSchedule: 'Monthly',
          baseCurveMm: 8.4,
          diameterMm: 14.0,
          powerRange: '-0.50 to -6.00',
          unitsPerPack: 6,
        },
        variants: [
          {
            sku: 'ACV-OASYS-M200',
            variantName: '-2.00D / BC 8.4',
            purchaseCost: '600.00',
            sellingPrice: '1250.00',
          },
        ],
      })
      .expect(201);
    const clVariantId = (
      clProductRes.body as ApiSuccessResponse<{
        variants: Array<{ id: string }>;
      }>
    ).data.variants[0].id;

    const expiredDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    const batchRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/batches')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        branchId: branchMoodbidriId,
        variantId: clVariantId,
        batchNumber: 'CL-EXPIRED-001',
        expiryDate: expiredDate,
        quantityReceived: '8',
        purchaseCost: '600.00',
        syncOpeningStock: true,
      })
      .expect(201);
    const expiredBatchId = (batchRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // Expiring/expired endpoint lists it
    const expiringRes = await request(app.getHttpServer())
      .get('/api/v1/inventory/expiring')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (
        expiringRes.body as ApiSuccessResponse<{
          items: Array<{ batchNumber: string; isSaleable: boolean }>;
        }>
      ).data.items.some(
        (b) => b.batchNumber === 'CL-EXPIRED-001' && b.isSaleable === false,
      ),
    ).toBe(true);

    // Attempt outbound saleable transfer of expired batch fails on dispatch
    const expTrfRes = await request(app.getHttpServer())
      .post('/api/v1/inventory/transfers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        sourceBranchId: branchMoodbidriId,
        destinationBranchId: branchMangaloreId,
        items: [
          {
            variantId: clVariantId,
            batchId: expiredBatchId,
            requestedQuantity: '2',
          },
        ],
      })
      .expect(201);
    const expTrfId = (expTrfRes.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    // Attempt outbound saleable transfer of expired batch fails immediately at submit (400)
    await request(app.getHttpServer())
      .post(`/api/v1/inventory/transfers/${expTrfId}/submit`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(400);

    // Attempt saleable DECREASE adjustment against expired batch fails (400)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        branchId: branchMoodbidriId,
        variantId: clVariantId,
        batchId: expiredBatchId,
        adjustmentType: 'DECREASE',
        quantity: '2',
        reason: 'Attempted saleable removal of expired lot',
      })
      .expect(400);

    // Controlled EXPIRY write-off of expired lot succeeds (201)
    await request(app.getHttpServer())
      .post('/api/v1/inventory/adjustments')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        branchId: branchMoodbidriId,
        variantId: clVariantId,
        batchId: expiredBatchId,
        adjustmentType: 'EXPIRY',
        quantity: '2',
        reason: 'Controlled disposal of expired contact lenses',
      })
      .expect(201);

    // 7. CSV Import (valid + duplicate + invalid + formula payload) & Export safety
    const csvPayload = [
      'name,productType,sku,variantName,purchaseCost,sellingPrice,mrp,hsnCode,gstRate,taxCategory,inventoryUnit',
      '"=cmd|calc",SUNGLASSES,CSV-SG-001,Polarized Black,900.00,1999.00,2499.00,90041000,18.00,TAXABLE_GST,PIECE',
      'Duplicate SKU Row,SPECTACLE_FRAME,RB3025-GLD-58,Gold Dup,1000.00,2000.00,,90031900,12.00,TAXABLE_GST,PIECE',
      ',ACCESSORY,CSV-BAD-001,No Name,10.00,50.00,,,,TAXABLE_GST,PIECE',
    ].join('\n');

    const previewRes = await request(app.getHttpServer())
      .post('/api/v1/products/import')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ fileName: 'module05-test.csv', csvContent: csvPayload })
      .expect(201);

    const preview = (
      previewRes.body as ApiSuccessResponse<{
        jobId: string;
        validRows: number;
        duplicateRows: number;
        errorRows: number;
      }>
    ).data;
    expect(preview.validRows).toBe(1);
    expect(preview.duplicateRows).toBe(1);
    expect(preview.errorRows).toBe(1);

    const confirmRes = await request(app.getHttpServer())
      .post(`/api/v1/products/import/${preview.jobId}/confirm`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ skipDuplicates: true })
      .expect(200);
    expect(
      (confirmRes.body as ApiSuccessResponse<{ importedRows: number }>).data
        .importedRows,
    ).toBe(1);

    const exportRes = await request(app.getHttpServer())
      .get('/api/v1/products/export')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(exportRes.headers['content-type']).toContain('text/csv');
    expect(exportRes.text).toContain(`"'=cmd|calc`);

    // 8. Product Deactivation
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${frameProduct.id}/status`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ isActive: false })
      .expect(200);

    // 9. Multi-Tenant Isolation (Org B cannot see or access Org A resources)
    await request(app.getHttpServer())
      .get(`/api/v1/products/${frameProduct.id}`)
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchOrgBId)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/inventory/transfers/${transfer.id}`)
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchOrgBId)
      .expect(404);

    // 10. Branch & RBAC Isolation: restricted Moodbidri-only staff cannot view valuation, create products, or access Mangalore stock
    const roleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'INV_VIEWER',
        name: 'Inventory Viewer',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.PRODUCTS_READ,
          OPTICA_PERMISSIONS.INVENTORY_READ,
        ],
      })
      .expect(201);
    const viewerRoleId = (roleRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    const inviteRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: staffEmail,
        roleId: viewerRoleId,
        branchIds: [branchMoodbidriId],
      })
      .expect(201);
    const inviteToken = (
      inviteRes.body as ApiSuccessResponse<{ token: string }>
    ).data.token;

    const acceptRes = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: inviteToken,
        firstName: 'Store',
        lastName: 'Viewer',
        password: 'StaffPassword#2026',
      })
      .expect(200);
    const staffToken = (acceptRes.body as ApiSuccessResponse<AuthPayload>).data
      .accessToken;

    // Missing products.create -> 403
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .send({
        name: 'Forbidden Create',
        productType: 'ACCESSORY',
        variants: [
          {
            variantName: 'Default',
            purchaseCost: '10.00',
            sellingPrice: '20.00',
          },
        ],
      })
      .expect(403);

    // Missing inventory.view_valuation -> 403
    await request(app.getHttpServer())
      .get('/api/v1/inventory/valuation')
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .expect(403);

    // Unassigned Mangalore branch -> 403
    await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchMangaloreId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchMoodbidriId)
      .expect(403);

    // Keep unused ref check happy via checking blackVariantId movement count = 0
    const blackMovements = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?variantId=${blackVariantId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (
        blackMovements.body as ApiSuccessResponse<{
          meta: { total: number };
        }>
      ).data.meta.total,
    ).toBe(0);
  });
});
