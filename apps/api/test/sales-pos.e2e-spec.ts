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

describeIfDb('Module 07 Sales, POS & Billing (e2e)', () => {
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
      await prisma.saleRefund.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesInvoice.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesReturn.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salePayment.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.sale.deleteMany({
        where: { organizationId: { in: createdOrgIds } },
      });
      await prisma.salesQuotation.deleteMany({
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

  it('executes quotation, POS checkout, split payment, family billing, GST invoice, return, credit note, and refund', async () => {
    const ts = Date.now();
    const ownerEmail = `pos-owner-${ts}@optica.test`;
    createdUserEmails.push(ownerEmail);

    const registerRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/auth/register`)
      .send({
        firstName: 'Aarav',
        lastName: 'Mehta',
        email: ownerEmail,
        password: 'Password@123',
        organizationName: `Optica POS ${ts}`,
        branchName: 'Main Flagship',
      })
      .expect(201);

    const authData = getData<AuthPayload>(registerRes);
    const token = authData.accessToken;
    const orgId = authData.context!.organizationId;
    const branchId = authData.context!.activeBranchId!;
    createdOrgIds.push(orgId);

    await prisma.organization.update({
      where: { id: orgId },
      data: {
        isGstRegistered: true,
        gstin: '27AABCU9603R1ZM',
        state: 'Maharashtra',
      },
    });
    await prisma.branch.update({
      where: { id: branchId },
      data: { state: 'Maharashtra' },
    });

    const headers = {
      Authorization: `Bearer ${token}`,
      [CONTEXT_HEADERS.ORGANIZATION_ID]: orgId,
      [CONTEXT_HEADERS.BRANCH_ID]: branchId,
    };

    const prodRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/products`)
      .set(headers)
      .send({
        productCode: `FRM-${ts}`,
        name: 'RayBan Classic Frame',
        productType: 'SPECTACLE_FRAME',
        inventoryUnit: 'PIECE',
        hsnCode: '9003',
        gstRate: '18.00',
        taxCategory: 'TAXABLE_GST',
        isPriceTaxInclusive: true,
        variants: [
          {
            sku: `RB-${ts}`,
            barcode: `BAR-${ts}`,
            variantName: 'Black 52mm',
            purchaseCost: '500.00',
            sellingPrice: '1180.00',
            mrp: '1400.00',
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
      .send({
        variantId,
        quantity: '5',
        unitCost: '500',
      })
      .expect(201);

    const fatherRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/customers`)
      .set(headers)
      .send({
        firstName: 'Mohammed',
        lastName: 'Ali',
        primaryPhone: '9820012345',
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

    // 1. POS Barcode Lookup
    const lookupRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/pos/barcode?code=BAR-${ts}`)
      .set(headers)
      .expect(200);
    const lookupData = getData<{
      items: Array<{ availableQuantity: string }>;
    }>(lookupRes);
    expect(lookupData.items).toHaveLength(1);
    expect(Number(lookupData.items[0].availableQuantity)).toBe(5);

    // 2. Create Quotation (must NOT deduct stock)
    const quoteRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/quotations`)
      .set(headers)
      .send({
        customerId: fatherId,
        wearerCustomerId: sonId,
        items: [{ productId: product.id, variantId, quantity: '2' }],
      })
      .expect(201);
    const quotation = getData<{
      id: string;
      quotationNumber: string;
      grandTotal: string;
    }>(quoteRes);
    expect(quotation.quotationNumber).toMatch(/^QTN-/);
    expect(Number(quotation.grandTotal)).toBe(2360);

    // Convert quotation to Draft Sale
    const convertRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/quotations/${quotation.id}/convert`)
      .set(headers)
      .send({})
      .expect(201);
    const convertedSale = getData<{ id: string; status: string }>(convertRes);
    expect(convertedSale.status).toBe('DRAFT');

    // 3. Checkout with split payments (CASH 1000 + UPI 1360) and idempotency key
    const idemKey = `pos-idem-${ts}`;
    const checkoutRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(headers)
      .send({
        saleId: convertedSale.id,
        customerId: fatherId,
        payerCustomerId: fatherId,
        wearerCustomerId: sonId,
        idempotencyKey: idemKey,
        items: [{ productId: product.id, variantId, quantity: '2' }],
        payments: [
          { paymentMethod: 'CASH', amount: '1000' },
          { paymentMethod: 'UPI', amount: '1360', referenceNumber: 'UPI-9988' },
        ],
      })
      .expect(201);

    const completedSale = getData<{
      id: string;
      status: string;
      paymentStatus: string;
      taxableAmount: string;
      cgstAmount: string;
      sgstAmount: string;
      items: Array<{ id: string }>;
      invoices: Array<{ id: string; invoiceType: string }>;
    }>(checkoutRes);
    expect(completedSale.status).toBe('COMPLETED');
    expect(completedSale.paymentStatus).toBe('PAID');
    expect(Number(completedSale.taxableAmount)).toBe(2000);
    expect(Number(completedSale.cgstAmount)).toBe(180);
    expect(Number(completedSale.sgstAmount)).toBe(180);
    expect(completedSale.invoices).toHaveLength(1);
    expect(completedSale.invoices[0].invoiceType).toBe('TAX_INVOICE');

    // Idempotent retry returns same sale without deducting extra stock
    const retryRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(headers)
      .send({
        customerId: fatherId,
        idempotencyKey: idemKey,
        items: [{ productId: product.id, variantId, quantity: '2' }],
        payments: [{ paymentMethod: 'CASH', amount: '2360' }],
      })
      .expect(201);
    expect(getData<{ id: string }>(retryRes).id).toBe(completedSale.id);

    // Verify stock deducted from 5 -> 3
    const afterLookup = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/pos/barcode?code=BAR-${ts}`)
      .set(headers)
      .expect(200);
    expect(
      Number(
        getData<{ items: Array<{ availableQuantity: string }> }>(afterLookup)
          .items[0].availableQuantity,
      ),
    ).toBe(3);

    // Verify PDF endpoint
    const invoiceId = completedSale.invoices[0].id;
    const pdfRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/invoices/${invoiceId}/pdf`)
      .set(headers)
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body as Uint8Array).toString('utf8')).toContain(
      '%PDF-1.4',
    );

    // 4. Reject insufficient stock
    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(headers)
      .send({
        walkInName: 'Walk-in Buyer',
        items: [{ productId: product.id, variantId, quantity: '10' }],
        payments: [{ paymentMethod: 'CASH', amount: '11800' }],
      })
      .expect(400);

    // 5. Partial Payment Credit Sale + Collect Balance
    const creditSaleRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/checkout`)
      .set(headers)
      .send({
        customerId: fatherId,
        allowCreditSale: true,
        items: [{ productId: product.id, variantId, quantity: '1' }],
        payments: [{ paymentMethod: 'CASH', amount: '500' }],
      })
      .expect(201);
    const creditSale = getData<{
      id: string;
      paymentStatus: string;
      balanceDue: string;
    }>(creditSaleRes);
    expect(creditSale.paymentStatus).toBe('PARTIAL');
    expect(Number(creditSale.balanceDue)).toBe(680);

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/payments/sales/${creditSale.id}`)
      .set(headers)
      .send({ paymentMethod: 'UPI', amount: '680', referenceNumber: 'UPI-BAL' })
      .expect(201);

    const settledSaleRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/${creditSale.id}`)
      .set(headers)
      .expect(200);
    const settledSale = getData<{ paymentStatus: string; balanceDue: string }>(
      settledSaleRes,
    );
    expect(settledSale.paymentStatus).toBe('PAID');
    expect(Number(settledSale.balanceDue)).toBe(0);

    // 6. Sales Return -> Approve (restock 1 unit + Credit Note) -> Refund
    const saleItemId = completedSale.items[0].id;
    const returnRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/returns`)
      .set(headers)
      .send({
        saleId: completedSale.id,
        reason: 'SIZE_FIT_ISSUE',
        items: [{ saleItemId, quantity: '1', isRestockable: true }],
      })
      .expect(201);
    const returnId = getData<{ id: string }>(returnRes).id;

    const approveReturnRes = await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/returns/${returnId}/approve`)
      .set(headers)
      .send({})
      .expect(201);
    const approvedReturn = getData<{
      status: string;
      creditNote: { invoiceType: string };
    }>(approveReturnRes);
    expect(approvedReturn.status).toBe('APPROVED');
    expect(approvedReturn.creditNote.invoiceType).toBe('CREDIT_NOTE');

    await request(app.getHttpServer())
      .post(`/${API_PREFIX}/sales/returns/${returnId}/refund`)
      .set(headers)
      .send({ paymentMethod: 'CASH', amount: '1180' })
      .expect(201);

    // 7. Reports Summary & Accounting Feed
    const reportsRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/reports/summary`)
      .set(headers)
      .expect(200);
    const reportsData = getData<{
      totalSalesCount: number;
      grossRevenue: string;
    }>(reportsRes);
    expect(reportsData.totalSalesCount).toBe(2);
    expect(Number(reportsData.grossRevenue)).toBe(3540);

    const feedRes = await request(app.getHttpServer())
      .get(`/${API_PREFIX}/sales/invoices/accounting-feed`)
      .set(headers)
      .expect(200);
    expect(
      getData<{ items: Array<unknown> }>(feedRes).items.length,
    ).toBeGreaterThanOrEqual(3);
  });
});
