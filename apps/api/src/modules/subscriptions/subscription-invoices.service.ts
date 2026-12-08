import { Injectable, NotFoundException } from '@nestjs/common';
import {
  BillingCycle,
  Prisma,
  SubscriptionInvoiceStatus,
} from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { calculateSubscriptionGst, round2 } from './proration.util';

@Injectable()
export class SubscriptionInvoicesService {
  constructor(private readonly prisma: PrismaService) {}

  async generateInvoiceInTx(
    tx: Prisma.TransactionClient,
    params: {
      subscriptionId: string;
      organizationId: string;
      idempotencyKey: string;
      planName: string;
      billingCycle: BillingCycle;
      periodStart: Date;
      periodEnd: Date;
      baseAmount: Prisma.Decimal;
      prorationCredit?: Prisma.Decimal;
      discountAmount?: Prisma.Decimal;
      status?: SubscriptionInvoiceStatus;
      amountPaid?: Prisma.Decimal;
      isCreditNote?: boolean;
      relatedInvoiceId?: string;
    },
  ) {
    const existing = await tx.subscriptionInvoice.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
      include: { lines: true },
    });
    if (existing) {
      return existing;
    }

    const [config, subscription, org] = await Promise.all([
      tx.subscriptionBillingConfig.upsert({
        where: { configKey: 'GLOBAL' },
        update: { nextInvoiceSequence: { increment: 1 } },
        create: {
          configKey: 'GLOBAL',
          nextInvoiceSequence: 2,
        },
      }),
      tx.subscription.findUnique({ where: { id: params.subscriptionId } }),
      tx.organization.findUnique({ where: { id: params.organizationId } }),
    ]);

    const seqNum = Math.max(1, config.nextInvoiceSequence - 1);
    const prefix = params.isCreditNote
      ? config.creditNotePrefix
      : config.invoicePrefix;
    const year = new Date().getFullYear();
    const invoiceNumber = `${prefix}-${year}-${String(seqNum).padStart(6, '0')}`;

    const prorationCredit = round2(
      params.prorationCredit ?? new Prisma.Decimal('0.00'),
    );
    const discountAmount = round2(
      params.discountAmount ?? new Prisma.Decimal('0.00'),
    );
    const rawTaxable = round2(
      params.baseAmount.sub(prorationCredit).sub(discountAmount),
    );
    const taxableAmount = rawTaxable.greaterThan(0)
      ? rawTaxable
      : new Prisma.Decimal('0.00');

    const gst = calculateSubscriptionGst({
      taxableAmount,
      gstEnabled: config.gstEnabled,
      gstRatePercent: config.gstRatePercent,
      platformStateCode: config.platformStateCode,
      orgStateCode: subscription?.billingStateCode ?? null,
    });

    const amountPaid = params.amountPaid ?? new Prisma.Decimal('0.00');
    const status =
      params.status ??
      (amountPaid.greaterThanOrEqualTo(gst.totalAmount) &&
      gst.totalAmount.greaterThan(0)
        ? 'PAID'
        : 'ISSUED');

    return tx.subscriptionInvoice.create({
      data: {
        invoiceNumber,
        subscriptionId: params.subscriptionId,
        organizationId: params.organizationId,
        status,
        isCreditNote: params.isCreditNote ?? false,
        relatedInvoiceId: params.relatedInvoiceId ?? null,
        idempotencyKey: params.idempotencyKey,
        currencyCode: config.defaultCurrency,
        platformLegalName: config.platformLegalName,
        platformBillingAddress: config.billingAddress,
        platformGstin: config.platformGstin,
        orgBillingName:
          subscription?.billingName || org?.legalName || org?.name || 'Tenant',
        orgBillingAddress: subscription?.billingAddress ?? null,
        orgBillingGstin: subscription?.billingGstin ?? org?.gstin ?? null,
        orgStateCode: subscription?.billingStateCode ?? null,
        planNameSnapshot: params.planName,
        billingCycle: params.billingCycle,
        periodStart: params.periodStart,
        periodEnd: params.periodEnd,
        baseAmount: round2(params.baseAmount),
        prorationCredit,
        discountAmount,
        taxableAmount: gst.taxableAmount,
        cgstAmount: gst.cgstAmount,
        sgstAmount: gst.sgstAmount,
        igstAmount: gst.igstAmount,
        totalTaxAmount: gst.totalTaxAmount,
        totalAmount: gst.totalAmount,
        amountPaid: round2(amountPaid),
        paidAt: status === 'PAID' ? new Date() : null,
        lines: {
          create: [
            {
              description: `${params.planName} (${params.billingCycle}) Subscription`,
              hsnSacCode: config.hsnSacCode,
              quantity: 1,
              unitAmount: round2(params.baseAmount),
              taxable: gst.taxableAmount,
              taxAmount: gst.totalTaxAmount,
              lineTotal: gst.totalAmount,
            },
          ],
        },
      },
      include: { lines: true },
    });
  }

  async listForOrganization(organizationId: string) {
    return this.prisma.subscriptionInvoice.findMany({
      where: { organizationId },
      orderBy: { issuedAt: 'desc' },
      include: { lines: true },
    });
  }

  async getForOrganization(organizationId: string, invoiceId: string) {
    const invoice = await this.prisma.subscriptionInvoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: { lines: true, payments: true, refunds: true },
    });
    if (!invoice) {
      throw new NotFoundException(
        `Subscription invoice ${invoiceId} not found`,
      );
    }
    return invoice;
  }

  async listAllPlatform(status?: string) {
    return this.prisma.subscriptionInvoice.findMany({
      where: status
        ? { status: status as SubscriptionInvoiceStatus }
        : undefined,
      orderBy: { issuedAt: 'desc' },
      take: 100,
      include: {
        organization: { select: { id: true, name: true } },
        lines: true,
      },
    });
  }

  renderPrintableHtml(invoice: {
    invoiceNumber: string;
    issuedAt: Date;
    status: string;
    isCreditNote: boolean;
    platformLegalName: string;
    platformBillingAddress: string | null;
    platformGstin: string | null;
    orgBillingName: string;
    orgBillingAddress: string | null;
    orgBillingGstin: string | null;
    planNameSnapshot: string;
    billingCycle: string;
    currencyCode: string;
    baseAmount: Prisma.Decimal;
    prorationCredit: Prisma.Decimal;
    taxableAmount: Prisma.Decimal;
    cgstAmount: Prisma.Decimal;
    sgstAmount: Prisma.Decimal;
    igstAmount: Prisma.Decimal;
    totalTaxAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    amountPaid: Prisma.Decimal;
  }): string {
    const title = invoice.isCreditNote ? 'CREDIT NOTE' : 'TAX INVOICE';
    return `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>${title} ${invoice.invoiceNumber}</title>
<style>body{font-family:Arial,sans-serif;margin:32px;color:#0f172a}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #cbd5e1;padding:8px;text-align:left;font-size:13px}.right{text-align:right}</style>
</head>
<body>
  <h2>${invoice.platformLegalName} — ${title}</h2>
  <p><strong>Invoice #:</strong> ${invoice.invoiceNumber} | <strong>Status:</strong> ${invoice.status} | <strong>Date:</strong> ${invoice.issuedAt.toISOString().slice(0, 10)}</p>
  <p><strong>Platform GSTIN:</strong> ${invoice.platformGstin || 'N/A'} | ${invoice.platformBillingAddress || ''}</p>
  <hr />
  <p><strong>Billed To:</strong> ${invoice.orgBillingName}<br/>
  GSTIN: ${invoice.orgBillingGstin || 'Unregistered'}<br/>
  ${invoice.orgBillingAddress || ''}</p>
  <table>
    <thead><tr><th>Description</th><th class="right">Amount (${invoice.currencyCode})</th></tr></thead>
    <tbody>
      <tr><td>${invoice.planNameSnapshot} (${invoice.billingCycle})</td><td class="right">${invoice.baseAmount.toFixed(2)}</td></tr>
      <tr><td>Proration Credit</td><td class="right">-${invoice.prorationCredit.toFixed(2)}</td></tr>
      <tr><td>Taxable Value</td><td class="right">${invoice.taxableAmount.toFixed(2)}</td></tr>
      <tr><td>CGST</td><td class="right">${invoice.cgstAmount.toFixed(2)}</td></tr>
      <tr><td>SGST</td><td class="right">${invoice.sgstAmount.toFixed(2)}</td></tr>
      <tr><td>IGST</td><td class="right">${invoice.igstAmount.toFixed(2)}</td></tr>
      <tr><th>Total</th><th class="right">${invoice.totalAmount.toFixed(2)}</th></tr>
      <tr><td>Amount Paid</td><td class="right">${invoice.amountPaid.toFixed(2)}</td></tr>
    </tbody>
  </table>
</body></html>`;
  }
}
