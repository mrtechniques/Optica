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

describeIfDb('Module 06 Suppliers & Procurement Management (e2e)', () => {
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
        await prisma.supplierInvoice.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.purchaseReturn.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.goodsReceivedNote.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.purchaseOrder.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.supplierProductMapping.deleteMany({
          where: { organizationId: { in: createdOrgIds } },
        });
        await prisma.supplier.deleteMany({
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

  it('executes complete Supplier, PO self-approval & revision, partial/damaged GRN -> InventoryMovementService, batch conversion, Purchase Return, Supplier Invoice -> Accounting Feed, and cross-tenant/branch isolation', async () => {
    const suffix = Date.now();
    const ownerAEmail = `proc-owner-a-${suffix}@optica-test.in`;
    const managerAEmail = `proc-mgr-a-${suffix}@optica-test.in`;
    const buyerAEmail = `proc-buyer-a-${suffix}@optica-test.in`;
    const ownerBEmail = `proc-owner-b-${suffix}@optica-test.in`;
    createdUserEmails.push(
      ownerAEmail,
      managerAEmail,
      buyerAEmail,
      ownerBEmail,
    );

    // 1. Register Organization A & Organization B
    const regARes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Amina',
        lastName: 'Owner',
        email: ownerAEmail,
        password: 'StrongPassword#2026',
        organizationName: `Optica Proc ${suffix}`,
        branchName: 'Moodbidri HQ',
      })
      .expect(201);

    const regA = (regARes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgAId = regA.context!.organizationId;
    const branchHqId = regA.context!.activeBranchId!;
    createdOrgIds.push(orgAId);

    const regBRes = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        firstName: 'TenantB',
        lastName: 'Owner',
        email: ownerBEmail,
        password: 'StrongPassword#2026',
        organizationName: `Other Proc ${suffix}`,
        branchName: 'Mumbai HQ',
      })
      .expect(201);
    const regB = (regBRes.body as ApiSuccessResponse<AuthPayload>).data;
    const orgBId = regB.context!.organizationId;
    const branchOrgBId = regB.context!.activeBranchId!;
    createdOrgIds.push(orgBId);

    // Create second branch in Org A (Mangalore)
    const branchMngRes = await request(app.getHttpServer())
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
    const branchMngId = (
      branchMngRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    // Create buyer & approver staff in Org A (Moodbidri only for buyer!)
    const buyerRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'BRANCH_BUYER',
        name: 'Branch Buyer',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.SUPPLIERS_VIEW,
          OPTICA_PERMISSIONS.PROCUREMENT_VIEW,
          OPTICA_PERMISSIONS.PROCUREMENT_CREATE_PO,
          OPTICA_PERMISSIONS.PROCUREMENT_UPDATE_PO,
          OPTICA_PERMISSIONS.PROCUREMENT_SUBMIT_PO,
        ],
      })
      .expect(201);
    const buyerRoleId = (
      buyerRoleRes.body as ApiSuccessResponse<{ id: string }>
    ).data.id;

    const invBuyer = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: buyerAEmail,
        roleId: buyerRoleId,
        branchIds: [branchHqId],
      })
      .expect(201);
    const acceptBuyer = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: (invBuyer.body as ApiSuccessResponse<{ token: string }>).data
          .token,
        firstName: 'Buyer',
        lastName: 'HQ',
        password: 'BuyerPassword#2026',
      })
      .expect(200);
    const buyerToken = (acceptBuyer.body as ApiSuccessResponse<AuthPayload>)
      .data.accessToken;

    const mgrRoleRes = await request(app.getHttpServer())
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        code: 'PROC_APPROVER',
        name: 'Procurement Approver',
        scope: 'BRANCH',
        permissionKeys: [
          OPTICA_PERMISSIONS.PROCUREMENT_VIEW,
          OPTICA_PERMISSIONS.PROCUREMENT_CREATE_PO,
          OPTICA_PERMISSIONS.PROCUREMENT_SUBMIT_PO,
          OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_PO,
          OPTICA_PERMISSIONS.PROCUREMENT_REJECT_PO,
        ],
      })
      .expect(201);
    const mgrRoleId = (mgrRoleRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    const invMgr = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        email: managerAEmail,
        roleId: mgrRoleId,
        branchIds: [branchHqId],
      })
      .expect(201);
    const acceptMgr = await request(app.getHttpServer())
      .post('/api/v1/auth/invitations/accept')
      .send({
        token: (invMgr.body as ApiSuccessResponse<{ token: string }>).data
          .token,
        firstName: 'Manager',
        lastName: 'HQ',
        password: 'ManagerPassword#2026',
      })
      .expect(200);
    const mgrToken = (acceptMgr.body as ApiSuccessResponse<AuthPayload>).data
      .accessToken;

    // 2. Create optical products (Spectacle Frame & Batch/Expiry Contact Lens)
    const frameProdRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        name: 'Ray-Ban Clubmaster Frame',
        productType: 'SPECTACLE_FRAME',
        inventoryUnit: 'PIECE',
        hsnCode: '90031900',
        gstRate: '12.00',
        taxCategory: 'TAXABLE_GST',
        variants: [
          {
            sku: 'RB-CM-51',
            variantName: 'Tortoise / 51mm',
            purchaseCost: '2000.00',
            sellingPrice: '5990.00',
          },
        ],
      })
      .expect(201);
    const frameProduct = (
      frameProdRes.body as ApiSuccessResponse<{
        id: string;
        variants: Array<{ id: string }>;
      }>
    ).data;
    const frameVariantId = frameProduct.variants[0].id;

    const clProdRes = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        name: 'Alcon Total30 Contact Lens',
        productType: 'CONTACT_LENS',
        inventoryUnit: 'PIECE',
        requiresBatchTracking: true,
        requiresExpiryTracking: true,
        hsnCode: '90013000',
        gstRate: '12.00',
        taxCategory: 'TAXABLE_GST',
        variants: [
          {
            sku: 'ALC-T30-150',
            variantName: '-1.50D',
            purchaseCost: '200.00',
            sellingPrice: '450.00',
          },
        ],
      })
      .expect(201);
    const clProduct = (
      clProdRes.body as ApiSuccessResponse<{
        id: string;
        variants: Array<{ id: string }>;
      }>
    ).data;
    const clVariantId = clProduct.variants[0].id;

    // 3. Supplier CRUD, Duplicate GSTIN policy, Primary Contact, Address, SKU Mapping w/ Box->Piece conversion
    const sup1Res = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        supplierName: 'Luxottica Wholesale India',
        supplierType: 'DISTRIBUTOR',
        gstin: '29ABCDE1234F1Z5',
        pan: 'ABCDE1234F',
        state: 'Karnataka',
        stateCode: '29',
        pincode: '560001',
        paymentTermsDays: 30,
      })
      .expect(201);
    const sup1 = (
      sup1Res.body as ApiSuccessResponse<{ id: string; supplierCode: string }>
    ).data;
    expect(sup1.supplierCode).toBe('SUP-000001');

    // Duplicate GSTIN rejected (409), unregistered supplier (no GSTIN) succeeds (201)
    await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        supplierName: 'Dup GSTIN Co',
        gstin: '29ABCDE1234F1Z5',
      })
      .expect(409);

    const supUnregRes = await request(app.getHttpServer())
      .post('/api/v1/suppliers')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        supplierName: 'Local Case Maker',
        supplierType: 'WHOLESALER',
      })
      .expect(201);
    const supUnregId = (supUnregRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // Block unregistered supplier & verify blocked supplier cannot create PO
    await request(app.getHttpServer())
      .patch(`/api/v1/suppliers/${supUnregId}/status`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ status: 'BLOCKED', reason: 'Quality non-compliance' })
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/procurement/purchase-orders')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({
        supplierId: supUnregId,
        items: [
          {
            productId: frameProduct.id,
            productVariantId: frameVariantId,
            orderedQuantity: '2',
            unitPrice: '500.00',
          },
        ],
      })
      .expect(400);

    // Primary Contact uniqueness check
    await request(app.getHttpServer())
      .post(`/api/v1/suppliers/${sup1.id}/contacts`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ name: 'Contact 1', isPrimary: true })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/suppliers/${sup1.id}/contacts`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ name: 'Contact 2', isPrimary: true })
      .expect(201);
    const contactsRes = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup1.id}/contacts`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    const primaryCount = (
      contactsRes.body as ApiSuccessResponse<Array<{ isPrimary: boolean }>>
    ).data.filter((c) => c.isPrimary).length;
    expect(primaryCount).toBe(1);

    // Map Contact Lens with 1 BOX = 6 PIECE packaging conversion
    const clMapRes = await request(app.getHttpServer())
      .post(`/api/v1/suppliers/${sup1.id}/products`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        productId: clProduct.id,
        productVariantId: clVariantId,
        supplierProductCode: 'ALC-BOX6-150',
        purchaseUnit: 'BOX',
        unitConversionFactor: '6',
        standardPurchasePrice: '1200.00',
      })
      .expect(201);
    const clMappingId = (clMapRes.body as ApiSuccessResponse<{ id: string }>)
      .data.id;

    // 4. Purchase Order Lifecycle, Self-Approval Policy & Rejection
    // Approver creates PO -> submits -> tries self-approve -> 403 Forbidden (allowPoSelfApproval=false)
    const selfPoRes = await request(app.getHttpServer())
      .post('/api/v1/procurement/purchase-orders')
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({
        supplierId: sup1.id,
        items: [
          {
            productId: frameProduct.id,
            productVariantId: frameVariantId,
            orderedQuantity: '10',
            unitPrice: '2000.00',
            discountPercentage: '10',
            taxRate: '12',
          },
          {
            productId: clProduct.id,
            productVariantId: clVariantId,
            supplierProductMappingId: clMappingId,
            orderedQuantity: '2',
            unit: 'BOX',
            unitConversionFactor: '6',
            unitPrice: '1200.00',
            taxRate: '12',
          },
        ],
      })
      .expect(201);
    const po1 = (
      selfPoRes.body as ApiSuccessResponse<{
        id: string;
        purchaseOrderNumber: string;
        grandTotal: string;
        items: Array<{ id: string; productVariantId: string }>;
      }>
    ).data;
    expect(po1.purchaseOrderNumber).toBe('PO-000001');
    // Line 1: 10*2000=20000 -10%=18000 +12%=20160; Line 2: 2*1200=2400 +12%=2688 -> Total = 22848.00
    expect(Number(po1.grandTotal)).toBe(22848);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/submit`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/approve`)
      .set('Authorization', `Bearer ${mgrToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({})
      .expect(403);

    // Buyer lacks approval permission -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/approve`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({})
      .expect(403);

    // Owner (different user) rejects first without reason -> 400; with reason -> 200; reopen -> edit -> submit -> approve -> verify stock is STILL ZERO!
    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/reject`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ reason: 'x' })
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/reject`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ reason: 'Check frame pricing tier' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/reopen`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ remarks: 'Adjusted and resubmitting' })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/submit`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/purchase-orders/${po1.id}/approve`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({})
      .expect(200);

    // Verify approved PO cannot be edited directly (409)
    await request(app.getHttpServer())
      .patch(`/api/v1/procurement/purchase-orders/${po1.id}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({ notes: 'Sneaky edit' })
      .expect(409);

    // Verify approval history has all transitions preserved
    const histRes = await request(app.getHttpServer())
      .get(`/api/v1/procurement/purchase-orders/${po1.id}/history`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (histRes.body as ApiSuccessResponse<unknown[]>).data.length,
    ).toBeGreaterThanOrEqual(4);

    // Critical Check: Stock MUST BE 0 before GRN acceptance!
    const invBeforeGrn = await request(app.getHttpServer())
      .get(`/api/v1/inventory/${frameVariantId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .expect(200);
    expect(
      (invBeforeGrn.body as ApiSuccessResponse<{ inventories: unknown[] }>).data
        .inventories.length,
    ).toBe(0);

    // 5. Partial & Inspected GRN -> InventoryMovementService & Batch Packaging Conversion
    const poFrameItemId = po1.items.find(
      (i) => i.productVariantId === frameVariantId,
    )!.id;
    const poClItemId = po1.items.find(
      (i) => i.productVariantId === clVariantId,
    )!.id;
    const futureExpiry = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
      .toISOString()
      .slice(0, 10);

    // GRN-1: Partial receipt of 6 received (4 accepted, 1 rejected, 1 damaged) frames + 2 boxes CL (12 pcs batch LOT-T30-A1)
    const grn1Res = await request(app.getHttpServer())
      .post('/api/v1/procurement/grn')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({
        purchaseOrderId: po1.id,
        supplierDeliveryNoteNumber: 'DC-001',
        items: [
          {
            purchaseOrderItemId: poFrameItemId,
            receivedQuantity: '6',
            acceptedQuantity: '4',
            rejectedQuantity: '1',
            damagedQuantity: '1',
            purchaseUnitCost: '2000.00',
            rejectionReason: '1 scratched, 1 bent hinge',
          },
          {
            purchaseOrderItemId: poClItemId,
            receivedQuantity: '2',
            acceptedQuantity: '2',
            batchNumber: 'LOT-T30-A1',
            expiryDate: futureExpiry,
            purchaseUnitCost: '1200.00',
          },
        ],
      })
      .expect(201);
    const grn1 = (
      grn1Res.body as ApiSuccessResponse<{ id: string; grnNumber: string }>
    ).data;
    expect(grn1.grnNumber).toBe('GRN-000001');

    // Accept GRN-1 with idempotency key, then replay same key -> no duplicate stock!
    const acc1Res = await request(app.getHttpServer())
      .post(`/api/v1/procurement/grn/${grn1.id}/accept`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({ idempotencyKey: 'grn1-idem-1' })
      .expect(200);
    expect(
      (acc1Res.body as ApiSuccessResponse<{ status: string }>).data.status,
    ).toBe('PARTIALLY_ACCEPTED');

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/grn/${grn1.id}/accept`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({ idempotencyKey: 'grn1-idem-1' })
      .expect(200);

    // Duplicate accept without matching key -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/procurement/grn/${grn1.id}/accept`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({})
      .expect(409);

    // Verify stock = ONLY 4 frames (not 6!) and 12 pieces CL (2 BOX * 6)!
    const frameStockAfterGrn1 = await request(app.getHttpServer())
      .get(`/api/v1/inventory/${frameVariantId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .expect(200);
    expect(
      Number(
        (
          frameStockAfterGrn1.body as ApiSuccessResponse<{
            inventories: Array<{ quantityOnHand: string }>;
          }>
        ).data.inventories[0].quantityOnHand,
      ),
    ).toBe(4);

    const clStockAfterGrn1 = await request(app.getHttpServer())
      .get(`/api/v1/inventory/${clVariantId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .expect(200);
    const clData = (
      clStockAfterGrn1.body as ApiSuccessResponse<{
        inventories: Array<{ quantityOnHand: string; averageUnitCost: string }>;
        batches: Array<{
          id: string;
          batchNumber: string;
          quantityAvailable: string;
        }>;
      }>
    ).data;
    expect(Number(clData.inventories[0].quantityOnHand)).toBe(12);
    expect(Number(clData.inventories[0].averageUnitCost)).toBe(200); // 1200 per BOX / 6 = 200 per PIECE
    expect(clData.batches[0].batchNumber).toBe('LOT-T30-A1');
    expect(Number(clData.batches[0].quantityAvailable)).toBe(12);
    const clBatchId = clData.batches[0].id;

    // PO must be PARTIALLY_RECEIVED
    const poAfterGrn1 = await request(app.getHttpServer())
      .get(`/api/v1/procurement/purchase-orders/${po1.id}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (poAfterGrn1.body as ApiSuccessResponse<{ status: string }>).data.status,
    ).toBe('PARTIALLY_RECEIVED');

    // Over-receipt on frames rejected (remaining = 6, trying 7 -> 400)
    await request(app.getHttpServer())
      .post('/api/v1/procurement/grn')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        purchaseOrderId: po1.id,
        items: [
          {
            purchaseOrderItemId: poFrameItemId,
            receivedQuantity: '7',
            acceptedQuantity: '7',
          },
        ],
      })
      .expect(400);

    // GRN-2 receives remaining 6 frames -> PO moves to FULLY_RECEIVED
    const grn2Res = await request(app.getHttpServer())
      .post('/api/v1/procurement/grn')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        purchaseOrderId: po1.id,
        items: [
          {
            purchaseOrderItemId: poFrameItemId,
            receivedQuantity: '6',
            acceptedQuantity: '6',
            purchaseUnitCost: '2000.00',
          },
        ],
      })
      .expect(201);
    const grn2Id = (grn2Res.body as ApiSuccessResponse<{ id: string }>).data.id;
    await request(app.getHttpServer())
      .post(`/api/v1/procurement/grn/${grn2Id}/accept`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    const poAfterGrn2 = await request(app.getHttpServer())
      .get(`/api/v1/procurement/purchase-orders/${po1.id}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (poAfterGrn2.body as ApiSuccessResponse<{ status: string }>).data.status,
    ).toBe('FULLY_RECEIVED');

    // 6. Purchase Return against GRN-1 Contact Lens batch
    const retRes = await request(app.getHttpServer())
      .post('/api/v1/procurement/returns')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({
        branchId: branchHqId,
        supplierId: sup1.id,
        purchaseOrderId: po1.id,
        grnId: grn1.id,
        reason: 'Wrong base curve batch received',
        items: [
          {
            productId: clProduct.id,
            productVariantId: clVariantId,
            inventoryBatchId: clBatchId,
            quantity: '3',
            unitCost: '200.00',
            condition: 'WRONG_ITEM',
            reason: 'Vendor shipped BC 8.4 instead of 8.6',
          },
        ],
      })
      .expect(201);
    const ret = (
      retRes.body as ApiSuccessResponse<{ id: string; returnNumber: string }>
    ).data;
    expect(ret.returnNumber).toBe('PRT-000001');

    // Stock unchanged until approved return dispatch!
    await request(app.getHttpServer())
      .post(`/api/v1/procurement/returns/${ret.id}/approve`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/procurement/returns/${ret.id}/dispatch`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);

    // Duplicate dispatch rejected (409)
    await request(app.getHttpServer())
      .post(`/api/v1/procurement/returns/${ret.id}/dispatch`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(409);

    // Verify CL stock reduced from 12 -> 9 pieces cleanly via InventoryMovementService
    const clStockAfterReturn = await request(app.getHttpServer())
      .get(`/api/v1/inventory/${clVariantId}`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .expect(200);
    expect(
      Number(
        (
          clStockAfterReturn.body as ApiSuccessResponse<{
            inventories: Array<{ quantityOnHand: string }>;
          }>
        ).data.inventories[0].quantityOnHand,
      ),
    ).toBe(9);

    // 7. Supplier Invoice Recording, Duplicate Block, Verification & Accounting Integration Feed
    const invRes = await request(app.getHttpServer())
      .post('/api/v1/procurement/invoices')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .send({
        branchId: branchHqId,
        supplierId: sup1.id,
        purchaseOrderId: po1.id,
        grnId: grn1.id,
        supplierInvoiceNumber: 'LUX-INV-9001',
        invoiceDate: '2026-12-03',
        dueDate: '2027-01-02',
        taxableAmount: '10400.00',
        cgstAmount: '624.00',
        sgstAmount: '624.00',
        taxAmount: '1248.00',
        grandTotal: '11648.00',
        documentReference: 'SCAN-9001',
      })
      .expect(201);
    const supInvId = (invRes.body as ApiSuccessResponse<{ id: string }>).data
      .id;

    // Duplicate invoice number for same supplier rejected (409)
    await request(app.getHttpServer())
      .post('/api/v1/procurement/invoices')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({
        branchId: branchHqId,
        supplierId: sup1.id,
        supplierInvoiceNumber: 'LUX-INV-9001',
        invoiceDate: '2026-12-03',
        taxableAmount: '1000.00',
        grandTotal: '1000.00',
      })
      .expect(409);

    const verifiedInvRes = await request(app.getHttpServer())
      .post(`/api/v1/procurement/invoices/${supInvId}/verify`)
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .send({})
      .expect(200);
    expect(
      (
        verifiedInvRes.body as ApiSuccessResponse<{
          status: string;
          accountingExportStatus: string;
        }>
      ).data.accountingExportStatus,
    ).toBe('READY_FOR_POSTING');

    const acctFeedRes = await request(app.getHttpServer())
      .get('/api/v1/procurement/invoices/accounting-feed')
      .set('Authorization', `Bearer ${regA.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .expect(200);
    expect(
      (
        acctFeedRes.body as ApiSuccessResponse<{
          items: Array<{ supplierInvoiceNumber: string }>;
        }>
      ).data.items[0].supplierInvoiceNumber,
    ).toBe('LUX-INV-9001');

    // 8. Cross-Tenant Isolation (Org B) & Cross-Branch Isolation (HQ buyer on Mangalore)
    await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${sup1.id}`)
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchOrgBId)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/procurement/purchase-orders/${po1.id}`)
      .set('Authorization', `Bearer ${regB.accessToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgBId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchOrgBId)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/procurement/purchase-orders?branchId=${branchMngId}`)
      .set('Authorization', `Bearer ${buyerToken}`)
      .set(CONTEXT_HEADERS.ORGANIZATION_ID, orgAId)
      .set(CONTEXT_HEADERS.BRANCH_ID, branchHqId)
      .expect(403);
  });
});
