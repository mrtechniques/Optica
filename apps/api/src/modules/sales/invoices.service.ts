import { Injectable, NotFoundException } from '@nestjs/common';
import {
  InvoiceType,
  Prisma,
  Sale,
  SaleItem,
  SalesInvoiceStatus,
  SalesReturn,
  SalesReturnItem,
} from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { PrismaService } from '../../database/prisma.service';
import { SalesNumberService } from './sales-number.service';
import { TaxCalculationService } from './tax-calculation.service';

@Injectable()
export class InvoicesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: SalesNumberService,
    private readonly taxCalculationService: TaxCalculationService,
  ) {}

  async listInvoices(
    context: FullTenantContext,
    query: {
      invoiceType?: InvoiceType;
      status?: SalesInvoiceStatus;
      search?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new Error('Active branch context is required');
    }
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where: Record<string, unknown> = {
      organizationId: context.organizationId,
      branchId,
    };
    if (query.invoiceType) {
      where.invoiceType = query.invoiceType;
    }
    if (query.status) {
      where.status = query.status;
    }
    if (query.search?.trim()) {
      where.OR = [
        {
          invoiceNumber: { contains: query.search.trim(), mode: 'insensitive' },
        },
        {
          sale: {
            saleNumber: { contains: query.search.trim(), mode: 'insensitive' },
          },
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.salesInvoice.findMany({
        where,
        include: {
          sale: {
            select: {
              id: true,
              saleNumber: true,
              paymentStatus: true,
              paidAmount: true,
              balanceDue: true,
              customer: {
                select: { id: true, displayName: true, customerNumber: true },
              },
              walkInName: true,
            },
          },
          salesReturn: { select: { id: true, returnNumber: true } },
        },
        orderBy: { issuedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.salesInvoice.count({ where }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getInvoice(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new Error('Active branch context is required');
    }
    const invoice = await this.prisma.salesInvoice.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
      },
      include: {
        sale: {
          select: {
            id: true,
            saleNumber: true,
            status: true,
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
            walkInName: true,
            walkInPhone: true,
            customer: {
              select: {
                id: true,
                displayName: true,
                customerNumber: true,
                primaryPhone: true,
              },
            },
            payerCustomer: {
              select: { id: true, displayName: true, customerNumber: true },
            },
            wearerCustomer: {
              select: { id: true, displayName: true, customerNumber: true },
            },
            paymentAllocations: {
              include: {
                payment: {
                  select: {
                    id: true,
                    paymentNumber: true,
                    paymentMethod: true,
                    amount: true,
                    referenceNumber: true,
                    paidAt: true,
                  },
                },
              },
            },
          },
        },
        salesReturn: {
          select: { id: true, returnNumber: true, reason: true },
        },
      },
    });
    if (!invoice) {
      throw new NotFoundException('Sales invoice not found');
    }
    return invoice;
  }

  async createInvoiceForSaleTx(
    tx: Prisma.TransactionClient,
    context: FullTenantContext,
    params: {
      sale: Sale & { items: SaleItem[] };
      organization: {
        name: string;
        legalName: string | null;
        isGstRegistered: boolean;
        gstin: string | null;
        state: string | null;
        addressLine1: string | null;
        city: string | null;
        financialYearStartMonth: number;
      };
      branch: {
        name: string;
        code: string;
        state: string | null;
        gstin: string | null;
        addressLine1: string | null;
        city: string | null;
        phone: string | null;
      };
      buyerSnapshot: Record<string, unknown>;
    },
  ) {
    const now = new Date();
    const financialYear = this.taxCalculationService.computeFinancialYear(
      now,
      params.organization.financialYearStartMonth,
    );
    const hasTax = new Prisma.Decimal(params.sale.taxAmount).gt(0);
    const invoiceType: InvoiceType = params.sale.isGstBill
      ? hasTax
        ? 'TAX_INVOICE'
        : 'BILL_OF_SUPPLY'
      : 'RETAIL_INVOICE';

    const branchId = context.activeBranchId!;
    const invoiceNumber = await this.numberService.allocateNext(
      context.organizationId,
      `INV:${branchId}:${financialYear}`,
      `INV-${financialYear}`,
      tx,
    );

    const hsnMap = new Map<
      string,
      {
        hsnCode: string;
        taxableAmount: Prisma.Decimal;
        cgstAmount: Prisma.Decimal;
        sgstAmount: Prisma.Decimal;
        igstAmount: Prisma.Decimal;
        cessAmount: Prisma.Decimal;
        totalTax: Prisma.Decimal;
      }
    >();

    for (const item of params.sale.items) {
      const hsn = item.hsnCodeSnapshot ?? 'UNSPECIFIED';
      const current = hsnMap.get(hsn) ?? {
        hsnCode: hsn,
        taxableAmount: new Prisma.Decimal(0),
        cgstAmount: new Prisma.Decimal(0),
        sgstAmount: new Prisma.Decimal(0),
        igstAmount: new Prisma.Decimal(0),
        cessAmount: new Prisma.Decimal(0),
        totalTax: new Prisma.Decimal(0),
      };
      current.taxableAmount = current.taxableAmount.add(item.taxableAmount);
      current.cgstAmount = current.cgstAmount.add(item.cgstAmount);
      current.sgstAmount = current.sgstAmount.add(item.sgstAmount);
      current.igstAmount = current.igstAmount.add(item.igstAmount);
      current.cessAmount = current.cessAmount.add(item.cessAmount);
      current.totalTax = current.totalTax.add(item.taxAmount);
      hsnMap.set(hsn, current);
    }

    const sellerSnapshot = {
      organizationName:
        params.organization.legalName ?? params.organization.name,
      tradeName: params.organization.name,
      branchName: params.branch.name,
      branchCode: params.branch.code,
      gstin: params.branch.gstin ?? params.organization.gstin,
      isGstRegistered: params.organization.isGstRegistered,
      state: params.branch.state ?? params.organization.state,
      addressLine1:
        params.branch.addressLine1 ?? params.organization.addressLine1,
      city: params.branch.city ?? params.organization.city,
      phone: params.branch.phone,
    };

    const lineItemsSnapshot = params.sale.items.map((item) => ({
      saleItemId: item.id,
      productId: item.productId,
      variantId: item.variantId,
      productName: item.productNameSnapshot,
      sku: item.skuSnapshot,
      hsnCode: item.hsnCodeSnapshot,
      quantity: item.quantity.toString(),
      unitPrice: item.unitPrice.toString(),
      discountAmount: item.discountAmount.toString(),
      gstRate: item.gstRate.toString(),
      cgstAmount: item.cgstAmount.toString(),
      sgstAmount: item.sgstAmount.toString(),
      igstAmount: item.igstAmount.toString(),
      cessAmount: item.cessAmount.toString(),
      taxableAmount: item.taxableAmount.toString(),
      taxAmount: item.taxAmount.toString(),
      lineTotal: item.lineTotal.toString(),
    }));

    const hsnSummarySnapshot = Array.from(hsnMap.values()).map((row) => ({
      hsnCode: row.hsnCode,
      taxableAmount: row.taxableAmount.toFixed(2),
      cgstAmount: row.cgstAmount.toFixed(2),
      sgstAmount: row.sgstAmount.toFixed(2),
      igstAmount: row.igstAmount.toFixed(2),
      cessAmount: row.cessAmount.toFixed(2),
      totalTax: row.totalTax.toFixed(2),
    }));

    return tx.salesInvoice.create({
      data: {
        organizationId: context.organizationId,
        branchId,
        saleId: params.sale.id,
        invoiceNumber,
        financialYear,
        invoiceType,
        status: 'ISSUED',
        issuedAt: now,
        sellerSnapshot,
        buyerSnapshot: params.buyerSnapshot as Prisma.InputJsonValue,
        lineItemsSnapshot,
        hsnSummarySnapshot,
        taxableAmount: params.sale.taxableAmount,
        cgstAmount: params.sale.cgstAmount,
        sgstAmount: params.sale.sgstAmount,
        igstAmount: params.sale.igstAmount,
        cessAmount: params.sale.cessAmount,
        taxAmount: params.sale.taxAmount,
        discountAmount: params.sale.discountAmount,
        additionalChargeAmount: params.sale.additionalChargeAmount,
        additionalChargesSnapshot:
          params.sale.additionalChargesSnapshot ?? undefined,
        roundOffAmount: params.sale.roundOffAmount,
        grandTotal: params.sale.grandTotal,
        currency: params.sale.currency,
        isGstInvoice: params.sale.isGstBill,
        isInterState: params.sale.isInterState,
        createdById: context.userId,
      },
    });
  }

  async createCreditNoteForReturnTx(
    tx: Prisma.TransactionClient,
    context: FullTenantContext,
    params: {
      salesReturn: SalesReturn & { items: SalesReturnItem[] };
      sale: Sale;
      financialYearStartMonth: number;
    },
  ) {
    const now = new Date();
    const financialYear = this.taxCalculationService.computeFinancialYear(
      now,
      params.financialYearStartMonth,
    );
    const branchId = context.activeBranchId!;
    const invoiceNumber = await this.numberService.allocateNext(
      context.organizationId,
      `CN:${branchId}:${financialYear}`,
      `CN-${financialYear}`,
      tx,
    );

    const originalInvoice = await tx.salesInvoice.findFirst({
      where: {
        organizationId: context.organizationId,
        saleId: params.sale.id,
        invoiceType: { not: 'CREDIT_NOTE' },
      },
      orderBy: { issuedAt: 'desc' },
    });

    return tx.salesInvoice.create({
      data: {
        organizationId: context.organizationId,
        branchId,
        saleId: params.sale.id,
        salesReturnId: params.salesReturn.id,
        invoiceNumber,
        financialYear,
        invoiceType: 'CREDIT_NOTE',
        status: 'ISSUED',
        issuedAt: now,
        sellerSnapshot: originalInvoice?.sellerSnapshot ?? {},
        buyerSnapshot: originalInvoice?.buyerSnapshot ?? {},
        lineItemsSnapshot: params.salesReturn.items.map((item) => ({
          saleItemId: item.saleItemId,
          productId: item.productId,
          variantId: item.variantId,
          quantity: item.quantity.toString(),
          taxableAmount: item.taxableAmount.toString(),
          taxAmount: item.taxAmount.toString(),
          lineTotal: item.lineTotal.toString(),
        })),
        taxableAmount: params.salesReturn.taxableAmount,
        cgstAmount: params.salesReturn.cgstAmount,
        sgstAmount: params.salesReturn.sgstAmount,
        igstAmount: params.salesReturn.igstAmount,
        cessAmount: params.salesReturn.cessAmount,
        taxAmount: params.salesReturn.taxAmount,
        discountAmount: 0,
        roundOffAmount: 0,
        grandTotal: params.salesReturn.totalReturnAmount,
        currency: params.sale.currency,
        isGstInvoice: params.sale.isGstBill,
        isInterState: params.sale.isInterState,
        createdById: context.userId,
      },
    });
  }

  async getAccountingFeed(
    context: FullTenantContext,
    query: { from?: string; to?: string },
  ) {
    const issuedAtFilter: { gte?: Date; lte?: Date } = {};
    if (query.from) {
      issuedAtFilter.gte = new Date(query.from);
    }
    if (query.to) {
      issuedAtFilter.lte = new Date(query.to);
    }
    const where: Prisma.SalesInvoiceWhereInput = {
      organizationId: context.organizationId,
      branchId: context.activeBranchId!,
      ...(Object.keys(issuedAtFilter).length > 0
        ? { issuedAt: issuedAtFilter }
        : {}),
    };

    const invoices = await this.prisma.salesInvoice.findMany({
      where,
      select: {
        id: true,
        invoiceNumber: true,
        financialYear: true,
        invoiceType: true,
        status: true,
        issuedAt: true,
        taxableAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        cessAmount: true,
        taxAmount: true,
        grandTotal: true,
        accountingExportStatus: true,
        accountingReferenceId: true,
        sale: {
          select: {
            id: true,
            saleNumber: true,
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
          },
        },
      },
      orderBy: { issuedAt: 'desc' },
      take: 200,
    });

    return { items: invoices };
  }

  renderPrintableHtml(
    invoice: Awaited<ReturnType<InvoicesService['getInvoice']>>,
  ): string {
    const seller = (invoice.sellerSnapshot ?? {}) as Record<
      string,
      string | boolean | null
    >;
    const buyer = (invoice.buyerSnapshot ?? {}) as Record<
      string,
      string | null
    >;
    const items = (invoice.lineItemsSnapshot ?? []) as Array<
      Record<string, string>
    >;
    const title =
      invoice.invoiceType === 'TAX_INVOICE'
        ? 'TAX INVOICE'
        : invoice.invoiceType === 'BILL_OF_SUPPLY'
          ? 'BILL OF SUPPLY'
          : invoice.invoiceType === 'CREDIT_NOTE'
            ? 'CREDIT NOTE'
            : 'RETAIL INVOICE';

    const rowsHtml = items
      .map(
        (item, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${String(item.productName ?? '')}${item.hsnCode ? `<br/><small>HSN: ${item.hsnCode}</small>` : ''}</td>
        <td style="text-align:right">${item.quantity ?? '0'}</td>
        <td style="text-align:right">${item.unitPrice ?? '0.00'}</td>
        <td style="text-align:right">${item.discountAmount ?? '0.00'}</td>
        <td style="text-align:right">${item.taxableAmount ?? '0.00'}</td>
        <td style="text-align:right">${item.taxAmount ?? '0.00'}</td>
        <td style="text-align:right"><strong>${item.lineTotal ?? '0.00'}</strong></td>
      </tr>`,
      )
      .join('');

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${title} - ${invoice.invoiceNumber}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; margin: 24px; font-size: 13px; }
    .header { display: flex; justify-content: space-between; border-bottom: 2px solid #111827; padding-bottom: 12px; margin-bottom: 16px; }
    .title { font-size: 20px; font-weight: 700; }
    .grid { display: flex; justify-content: space-between; margin-bottom: 16px; gap: 24px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 16px; }
    th, td { border: 1px solid #d1d5db; padding: 8px; }
    th { background: #f3f4f6; text-align: left; }
    .totals { width: 320px; margin-left: auto; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">${String(seller.organizationName ?? 'OPTICA')}</div>
      <div>${String(seller.branchName ?? '')}</div>
      ${seller.gstin ? `<div>GSTIN: ${String(seller.gstin)}</div>` : ''}
      ${seller.state ? `<div>State: ${String(seller.state)}</div>` : ''}
    </div>
    <div style="text-align:right">
      <div class="title">${title}</div>
      <div><strong>Invoice #:</strong> ${invoice.invoiceNumber}</div>
      <div><strong>FY:</strong> ${invoice.financialYear}</div>
      <div><strong>Date:</strong> ${invoice.issuedAt.toISOString().slice(0, 10)}</div>
    </div>
  </div>
  <div class="grid">
    <div>
      <strong>Billed To:</strong><br/>
      ${String(buyer.displayName ?? buyer.walkInName ?? 'Walk-in Customer')}<br/>
      ${buyer.phone ? `Phone: ${buyer.phone}<br/>` : ''}
      ${buyer.gstin ? `GSTIN: ${buyer.gstin}<br/>` : ''}
      ${buyer.state ? `State: ${buyer.state}` : ''}
    </div>
    <div style="text-align:right">
      ${invoice.sale ? `<div><strong>Sale #:</strong> ${invoice.sale.saleNumber}</div>` : ''}
      ${invoice.sale ? `<div><strong>Payment Status:</strong> ${invoice.sale.paymentStatus}</div>` : ''}
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Item</th>
        <th style="text-align:right">Qty</th>
        <th style="text-align:right">Rate</th>
        <th style="text-align:right">Discount</th>
        <th style="text-align:right">Taxable</th>
        <th style="text-align:right">Tax</th>
        <th style="text-align:right">Total</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <table class="totals">
    <tr><td>Taxable Amount</td><td style="text-align:right">${invoice.taxableAmount.toString()}</td></tr>
    ${invoice.isGstInvoice ? `<tr><td>CGST</td><td style="text-align:right">${invoice.cgstAmount.toString()}</td></tr><tr><td>SGST</td><td style="text-align:right">${invoice.sgstAmount.toString()}</td></tr><tr><td>IGST</td><td style="text-align:right">${invoice.igstAmount.toString()}</td></tr>` : ''}
    <tr><td><strong>Grand Total (${invoice.currency})</strong></td><td style="text-align:right"><strong>${invoice.grandTotal.toString()}</strong></td></tr>
  </table>
</body>
</html>`;
  }

  generateSimplePdfBuffer(
    invoice: Awaited<ReturnType<InvoicesService['getInvoice']>>,
  ): Buffer {
    type SnapshotMap = Record<
      string,
      string | number | boolean | null | undefined
    >;
    const seller = (invoice.sellerSnapshot ?? {}) as SnapshotMap;
    const buyer = (invoice.buyerSnapshot ?? {}) as SnapshotMap;
    const items = (invoice.lineItemsSnapshot ?? []) as SnapshotMap[];

    const sanitize = (str: string) =>
      str.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

    const lines: string[] = [
      `${String(seller.organizationName ?? 'OPTICA')} - ${invoice.invoiceType}`,
      `Invoice: ${invoice.invoiceNumber}  |  FY: ${invoice.financialYear}  |  Date: ${invoice.issuedAt.toISOString().slice(0, 10)}`,
      `Branch: ${String(seller.branchName ?? '')}${seller.gstin ? `  |  GSTIN: ${String(seller.gstin)}` : ''}`,
      `Customer: ${String(buyer.displayName ?? buyer.walkInName ?? 'Walk-in Customer')}`,
      '--------------------------------------------------------------------------',
    ];

    for (const item of items) {
      lines.push(
        `${String(item.productName ?? '')} x ${String(item.quantity ?? 1)} @ ${String(item.unitPrice ?? 0)} = ${String(item.lineTotal ?? 0)}`,
      );
    }

    lines.push(
      '--------------------------------------------------------------------------',
    );
    lines.push(
      `Taxable: ${invoice.taxableAmount.toString()}  |  Tax: ${invoice.taxAmount.toString()}`,
    );
    if (invoice.isGstInvoice) {
      lines.push(
        `CGST: ${invoice.cgstAmount.toString()}  |  SGST: ${invoice.sgstAmount.toString()}  |  IGST: ${invoice.igstAmount.toString()}`,
      );
    }
    lines.push(
      `Grand Total (${invoice.currency}): ${invoice.grandTotal.toString()}`,
    );

    const streamOps = ['BT', '/F1 11 Tf', '50 760 Td', '16 TL'];
    lines.forEach((line, idx) => {
      if (idx === 0) {
        streamOps.push(`(${sanitize(line)}) Tj`);
      } else {
        streamOps.push(`T* (${sanitize(line)}) Tj`);
      }
    });
    streamOps.push('ET');
    const contentStream = streamOps.join('\n');

    const objects: string[] = [
      '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n',
      '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n',
      '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n',
      `4 0 obj << /Length ${Buffer.byteLength(contentStream, 'utf8')} >> stream\n${contentStream}\nendstream endobj\n`,
      '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n',
    ];

    let pdf = '%PDF-1.4\n';
    const offsets: number[] = [0];
    for (const obj of objects) {
      offsets.push(Buffer.byteLength(pdf, 'utf8'));
      pdf += obj;
    }
    const xrefOffset = Buffer.byteLength(pdf, 'utf8');
    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
    for (let i = 1; i < offsets.length; i += 1) {
      pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    }
    pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

    return Buffer.from(pdf, 'utf8');
  }
}
