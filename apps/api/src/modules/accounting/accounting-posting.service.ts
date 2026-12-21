import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, VoucherType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  nextAccountingSequence,
  parseDateOnly,
  SYSTEM_LEDGER_CODES,
  toDecimal,
  toNum,
} from './accounting-helpers';
import { ChartOfAccountsService } from './chart-of-accounts.service';
import { FiscalYearService } from './fiscal-year.service';

export interface PostingLineInput {
  ledgerAccountId: string;
  costCentreId?: string | null;
  debitAmount: Prisma.Decimal.Value;
  creditAmount: Prisma.Decimal.Value;
  narration?: string | null;
  partyType?: string | null;
  partyId?: string | null;
}

export interface ValidatedLine {
  ledgerAccountId: string;
  costCentreId: string | null;
  debitAmount: Prisma.Decimal;
  creditAmount: Prisma.Decimal;
  narration: string | null;
  partyType: string | null;
  partyId: string | null;
}

export function validateAndComputeLines(lines: PostingLineInput[]): {
  validatedLines: ValidatedLine[];
  totalDebit: Prisma.Decimal;
  totalCredit: Prisma.Decimal;
} {
  if (!Array.isArray(lines) || lines.length < 2) {
    throw new BadRequestException(
      'Double-entry voucher requires at least two lines.',
    );
  }

  let totalDebit = new Prisma.Decimal(0);
  let totalCredit = new Prisma.Decimal(0);
  const validatedLines: ValidatedLine[] = [];

  for (let idx = 0; idx < lines.length; idx += 1) {
    const raw = lines[idx];
    const dr = toDecimal(raw.debitAmount);
    const cr = toDecimal(raw.creditAmount);

    if (dr.lt(0) || cr.lt(0)) {
      throw new BadRequestException(
        `Line ${idx + 1}: debit and credit amounts must be non-negative.`,
      );
    }
    if (dr.gt(0) && cr.gt(0)) {
      throw new BadRequestException(
        `Line ${idx + 1}: a single line cannot have both debit and credit amounts.`,
      );
    }
    if (dr.eq(0) && cr.eq(0)) {
      throw new BadRequestException(
        `Line ${idx + 1}: either debit or credit amount must be greater than zero.`,
      );
    }

    totalDebit = totalDebit.plus(dr);
    totalCredit = totalCredit.plus(cr);

    validatedLines.push({
      ledgerAccountId: raw.ledgerAccountId,
      costCentreId: raw.costCentreId ?? null,
      debitAmount: dr,
      creditAmount: cr,
      narration: raw.narration ?? null,
      partyType: raw.partyType ?? null,
      partyId: raw.partyId ?? null,
    });
  }

  totalDebit = totalDebit.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
  totalCredit = totalCredit.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

  if (totalDebit.lte(0)) {
    throw new BadRequestException(
      'Voucher total amount must be greater than zero.',
    );
  }

  if (!totalDebit.equals(totalCredit)) {
    throw new BadRequestException(
      `Voucher is unbalanced: total debits (${totalDebit.toFixed(2)}) must equal total credits (${totalCredit.toFixed(2)}).`,
    );
  }

  return { validatedLines, totalDebit, totalCredit };
}

@Injectable()
export class AccountingPostingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly coaService: ChartOfAccountsService,
    private readonly fiscalYearService: FiscalYearService,
  ) {}

  async verifyAccountsAndCostCentresTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    lines: ValidatedLine[],
  ) {
    const ledgerIds = Array.from(new Set(lines.map((l) => l.ledgerAccountId)));
    const ledgers = await tx.ledgerAccount.findMany({
      where: { organizationId, id: { in: ledgerIds } },
      select: { id: true, isActive: true, name: true },
    });
    if (ledgers.length !== ledgerIds.length) {
      throw new BadRequestException(
        'One or more ledger accounts do not belong to this organization.',
      );
    }
    const inactive = ledgers.find((l) => !l.isActive);
    if (inactive) {
      throw new BadRequestException(
        `Ledger account "${inactive.name}" is inactive and cannot be posted to.`,
      );
    }

    const ccIds = Array.from(
      new Set(
        lines
          .map((l) => l.costCentreId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    if (ccIds.length > 0) {
      const ccs = await tx.costCentre.findMany({
        where: { organizationId, id: { in: ccIds }, isActive: true },
        select: { id: true },
      });
      if (ccs.length !== ccIds.length) {
        throw new BadRequestException(
          'One or more cost centres are invalid or inactive.',
        );
      }
    }
  }

  async postVoucherTx(
    tx: Prisma.TransactionClient,
    params: {
      organizationId: string;
      branchId?: string | null;
      actorUserId?: string | null;
      voucherType: VoucherType;
      voucherDate: Date | string;
      referenceNumber?: string | null;
      narration?: string | null;
      lines: PostingLineInput[];
      sourceModule?: string | null;
      sourceRecordId?: string | null;
      sourceEvent?: string | null;
      idempotencyKey?: string | null;
      rejectIfDuplicate?: boolean;
    },
  ) {
    const {
      organizationId,
      branchId,
      actorUserId,
      voucherType,
      referenceNumber,
      narration,
      sourceModule,
      sourceRecordId,
      sourceEvent,
      idempotencyKey,
      rejectIfDuplicate = true,
    } = params;

    if (idempotencyKey) {
      const existingRef = await tx.accountingPostingReference.findUnique({
        where: {
          organizationId_idempotencyKey: { organizationId, idempotencyKey },
        },
        include: {
          voucher: { include: { lines: true } },
        },
      });
      if (existingRef) {
        if (rejectIfDuplicate) {
          throw new ConflictException(
            `Source record has already been posted (voucher ${existingRef.voucher.voucherNumber}).`,
          );
        }
        return existingRef.voucher;
      }
    }

    if (sourceModule && sourceRecordId && sourceEvent) {
      const existingSrc = await tx.accountingPostingReference.findUnique({
        where: {
          organizationId_sourceModule_sourceRecordId_sourceEvent: {
            organizationId,
            sourceModule,
            sourceRecordId,
            sourceEvent,
          },
        },
        include: {
          voucher: { include: { lines: true } },
        },
      });
      if (existingSrc) {
        if (rejectIfDuplicate) {
          throw new ConflictException(
            `Source record ${sourceModule}:${sourceRecordId} (${sourceEvent}) is already posted.`,
          );
        }
        return existingSrc.voucher;
      }
    }

    const { validatedLines, totalDebit, totalCredit } = validateAndComputeLines(
      params.lines,
    );
    await this.verifyAccountsAndCostCentresTx(
      tx,
      organizationId,
      validatedLines,
    );

    const vDate = parseDateOnly(params.voucherDate);
    const period = await this.fiscalYearService.resolveOpenPeriodForDateTx(
      tx,
      organizationId,
      vDate,
    );

    const prefix = voucherType.slice(0, 3);
    const voucherNumber = await nextAccountingSequence(
      tx,
      organizationId,
      `VOUCHER:${period.fiscalYear.code}:${voucherType}`,
      `${prefix}-${period.fiscalYear.code}`,
    );

    const voucher = await tx.accountingVoucher.create({
      data: {
        organizationId,
        branchId: branchId ?? null,
        fiscalYearId: period.fiscalYearId,
        periodId: period.id,
        voucherNumber,
        voucherType,
        status: 'POSTED',
        voucherDate: vDate,
        referenceNumber: referenceNumber ?? null,
        narration: narration ?? null,
        totalDebit,
        totalCredit,
        sourceModule: sourceModule ?? null,
        sourceRecordId: sourceRecordId ?? null,
        sourceEvent: sourceEvent ?? null,
        createdById: actorUserId ?? null,
        postedById: actorUserId ?? null,
        postedAt: new Date(),
        lines: {
          create: validatedLines.map((l) => ({
            organizationId,
            ledgerAccountId: l.ledgerAccountId,
            costCentreId: l.costCentreId,
            debitAmount: l.debitAmount,
            creditAmount: l.creditAmount,
            narration: l.narration,
            partyType: l.partyType,
            partyId: l.partyId,
          })),
        },
      },
      include: {
        lines: {
          include: {
            ledgerAccount: {
              select: { id: true, code: true, name: true, nature: true },
            },
          },
        },
      },
    });

    if (sourceModule && sourceRecordId && sourceEvent) {
      try {
        await tx.accountingPostingReference.create({
          data: {
            organizationId,
            sourceModule,
            sourceRecordId,
            sourceEvent,
            idempotencyKey:
              idempotencyKey ??
              `${sourceModule}:${sourceRecordId}:${sourceEvent}`,
            voucherId: voucher.id,
          },
        });
      } catch (err) {
        if (
          err instanceof Prisma.PrismaClientKnownRequestError &&
          err.code === 'P2002'
        ) {
          throw new ConflictException(
            `Source record ${sourceModule}:${sourceRecordId} (${sourceEvent}) is already posted.`,
          );
        }
        throw err;
      }
    }

    return voucher;
  }

  async postSalesInvoice(
    organizationId: string,
    actorUserId: string,
    invoiceId: string,
  ) {
    const voucher = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.salesInvoice.findFirst({
        where: { id: invoiceId, organizationId },
        include: { sale: true },
      });
      if (!invoice) {
        throw new NotFoundException('Sales invoice not found.');
      }
      if (invoice.status === 'VOIDED') {
        throw new BadRequestException('Cannot post a voided sales invoice.');
      }

      const debtors = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.SUNDRY_DEBTORS,
      );
      const salesRev = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.SALES_REVENUE,
      );

      const grandTotal = toDecimal(invoice.grandTotal);
      const cgst = toDecimal(invoice.cgstAmount);
      const sgst = toDecimal(invoice.sgstAmount);
      const igst = toDecimal(invoice.igstAmount);
      const roundOff = toDecimal(invoice.roundOffAmount);
      const netRevenue = grandTotal
        .minus(cgst)
        .minus(sgst)
        .minus(igst)
        .minus(roundOff);

      const lines: PostingLineInput[] = [
        {
          ledgerAccountId: debtors.id,
          debitAmount: grandTotal,
          creditAmount: 0,
          narration: `Sales Invoice ${invoice.invoiceNumber}`,
          partyType: 'CUSTOMER',
          partyId: invoice.sale?.customerId ?? null,
        },
        {
          ledgerAccountId: salesRev.id,
          debitAmount: 0,
          creditAmount: netRevenue,
          narration: `Sales revenue ${invoice.invoiceNumber}`,
        },
      ];

      if (!roundOff.eq(0)) {
        const roundOffAcc = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.ROUND_OFF,
        );
        lines.push({
          ledgerAccountId: roundOffAcc.id,
          debitAmount: roundOff.lt(0) ? roundOff.abs() : 0,
          creditAmount: roundOff.gt(0) ? roundOff : 0,
          narration: `Round-off ${invoice.invoiceNumber}`,
        });
      }

      if (cgst.gt(0)) {
        const outCgst = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.OUTPUT_CGST,
        );
        lines.push({
          ledgerAccountId: outCgst.id,
          debitAmount: 0,
          creditAmount: cgst,
          narration: `Output CGST ${invoice.invoiceNumber}`,
        });
      }
      if (sgst.gt(0)) {
        const outSgst = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.OUTPUT_SGST,
        );
        lines.push({
          ledgerAccountId: outSgst.id,
          debitAmount: 0,
          creditAmount: sgst,
          narration: `Output SGST ${invoice.invoiceNumber}`,
        });
      }
      if (igst.gt(0)) {
        const outIgst = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.OUTPUT_IGST,
        );
        lines.push({
          ledgerAccountId: outIgst.id,
          debitAmount: 0,
          creditAmount: igst,
          narration: `Output IGST ${invoice.invoiceNumber}`,
        });
      }

      const posted = await this.postVoucherTx(tx, {
        organizationId,
        branchId: invoice.branchId,
        actorUserId,
        voucherType: 'SALES',
        voucherDate: invoice.issuedAt,
        referenceNumber: invoice.invoiceNumber,
        narration: `Auto-posted Sales Invoice ${invoice.invoiceNumber}`,
        lines,
        sourceModule: 'SALES',
        sourceRecordId: invoice.id,
        sourceEvent: 'SALES_INVOICE_POSTED',
        idempotencyKey: `SALES_INVOICE:${invoice.id}`,
      });

      if (invoice.isGstInvoice || cgst.gt(0) || sgst.gt(0) || igst.gt(0)) {
        const buyer = invoice.buyerSnapshot as Record<string, unknown> | null;
        await tx.gSTTransaction.upsert({
          where: {
            organizationId_sourceModule_sourceRecordId_direction: {
              organizationId,
              sourceModule: 'SALES',
              sourceRecordId: invoice.id,
              direction: 'OUTPUT',
            },
          },
          create: {
            organizationId,
            branchId: invoice.branchId,
            direction: 'OUTPUT',
            sourceModule: 'SALES',
            sourceRecordId: invoice.id,
            documentNumber: invoice.invoiceNumber,
            documentDate: parseDateOnly(invoice.issuedAt),
            partyGstin:
              typeof buyer?.gstin === 'string'
                ? buyer.gstin.slice(0, 20)
                : null,
            isInterState: invoice.isInterState,
            taxableAmount: toDecimal(invoice.taxableAmount),
            cgstAmount: cgst,
            sgstAmount: sgst,
            igstAmount: igst,
            cessAmount: toDecimal(invoice.cessAmount),
            totalTax: cgst
              .plus(sgst)
              .plus(igst)
              .plus(toDecimal(invoice.cessAmount)),
            voucherId: posted.id,
          },
          update: {
            voucherId: posted.id,
          },
        });
      }

      await tx.salesInvoice.update({
        where: { id: invoice.id },
        data: {
          accountingExportStatus: 'POSTED',
          accountingReferenceId: posted.id,
        },
      });

      return posted;
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.integration.sales_invoice_posted',
      entityType: 'AccountingVoucher',
      entityId: voucher.id,
      metadata: { invoiceId, voucherNumber: voucher.voucherNumber },
    });

    return {
      ...voucher,
      totalDebit: toNum(voucher.totalDebit),
      totalCredit: toNum(voucher.totalCredit),
    };
  }

  async postSupplierInvoice(
    organizationId: string,
    actorUserId: string,
    supplierInvoiceId: string,
  ) {
    const voucher = await this.prisma.$transaction(async (tx) => {
      const inv = await tx.supplierInvoice.findFirst({
        where: { id: supplierInvoiceId, organizationId },
        include: { supplier: true },
      });
      if (!inv) {
        throw new NotFoundException('Supplier invoice not found.');
      }

      const purchaseAcc = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.PURCHASE_ACCOUNT,
      );
      const creditors = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.SUNDRY_CREDITORS,
      );

      const grandTotal = toDecimal(inv.grandTotal);
      const cgst = toDecimal(inv.cgstAmount);
      const sgst = toDecimal(inv.sgstAmount);
      const igst = toDecimal(inv.igstAmount);
      const netPurchase = grandTotal.minus(cgst).minus(sgst).minus(igst);

      const lines: PostingLineInput[] = [
        {
          ledgerAccountId: purchaseAcc.id,
          debitAmount: netPurchase,
          creditAmount: 0,
          narration: `Purchase bill ${inv.supplierInvoiceNumber}`,
        },
        {
          ledgerAccountId: creditors.id,
          debitAmount: 0,
          creditAmount: grandTotal,
          narration: `Payable to ${inv.supplier.supplierName}`,
          partyType: 'SUPPLIER',
          partyId: inv.supplierId,
        },
      ];

      if (cgst.gt(0)) {
        const inCgst = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.INPUT_CGST,
        );
        lines.push({
          ledgerAccountId: inCgst.id,
          debitAmount: cgst,
          creditAmount: 0,
          narration: `Input CGST ${inv.supplierInvoiceNumber}`,
        });
      }
      if (sgst.gt(0)) {
        const inSgst = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.INPUT_SGST,
        );
        lines.push({
          ledgerAccountId: inSgst.id,
          debitAmount: sgst,
          creditAmount: 0,
          narration: `Input SGST ${inv.supplierInvoiceNumber}`,
        });
      }
      if (igst.gt(0)) {
        const inIgst = await this.coaService.resolveSystemLedgerTx(
          tx,
          organizationId,
          SYSTEM_LEDGER_CODES.INPUT_IGST,
        );
        lines.push({
          ledgerAccountId: inIgst.id,
          debitAmount: igst,
          creditAmount: 0,
          narration: `Input IGST ${inv.supplierInvoiceNumber}`,
        });
      }

      const posted = await this.postVoucherTx(tx, {
        organizationId,
        branchId: inv.branchId,
        actorUserId,
        voucherType: 'PURCHASE',
        voucherDate: inv.invoiceDate,
        referenceNumber: inv.supplierInvoiceNumber,
        narration: `Auto-posted Supplier Invoice ${inv.supplierInvoiceNumber}`,
        lines,
        sourceModule: 'PROCUREMENT',
        sourceRecordId: inv.id,
        sourceEvent: 'SUPPLIER_INVOICE_POSTED',
        idempotencyKey: `SUPPLIER_INVOICE:${inv.id}`,
      });

      if (cgst.gt(0) || sgst.gt(0) || igst.gt(0)) {
        await tx.gSTTransaction.upsert({
          where: {
            organizationId_sourceModule_sourceRecordId_direction: {
              organizationId,
              sourceModule: 'PROCUREMENT',
              sourceRecordId: inv.id,
              direction: 'INPUT',
            },
          },
          create: {
            organizationId,
            branchId: inv.branchId,
            direction: 'INPUT',
            sourceModule: 'PROCUREMENT',
            sourceRecordId: inv.id,
            documentNumber: inv.supplierInvoiceNumber,
            documentDate: parseDateOnly(inv.invoiceDate),
            partyGstin: inv.supplier.gstin ?? null,
            isInterState: igst.gt(0),
            taxableAmount: toDecimal(inv.taxableAmount),
            cgstAmount: cgst,
            sgstAmount: sgst,
            igstAmount: igst,
            cessAmount: 0,
            totalTax: cgst.plus(sgst).plus(igst),
            voucherId: posted.id,
          },
          update: {
            voucherId: posted.id,
          },
        });
      }

      await tx.supplierInvoice.update({
        where: { id: inv.id },
        data: {
          accountingExportStatus: 'POSTED',
          accountingReferenceId: posted.id,
        },
      });

      return posted;
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.integration.supplier_invoice_posted',
      entityType: 'AccountingVoucher',
      entityId: voucher.id,
      metadata: { supplierInvoiceId, voucherNumber: voucher.voucherNumber },
    });

    return {
      ...voucher,
      totalDebit: toNum(voucher.totalDebit),
      totalCredit: toNum(voucher.totalCredit),
    };
  }

  async postSalePayment(
    organizationId: string,
    actorUserId: string,
    paymentId: string,
  ) {
    const voucher = await this.prisma.$transaction(async (tx) => {
      const payment = await tx.salePayment.findFirst({
        where: { id: paymentId, organizationId },
      });
      if (!payment) {
        throw new NotFoundException('Sale payment not found.');
      }

      const debitCode =
        payment.paymentMethod === 'CASH'
          ? SYSTEM_LEDGER_CODES.CASH_IN_HAND
          : SYSTEM_LEDGER_CODES.BANK_DEFAULT;
      const cashOrBank = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        debitCode,
      );
      const debtors = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.SUNDRY_DEBTORS,
      );

      const amount = toDecimal(payment.amount);
      return this.postVoucherTx(tx, {
        organizationId,
        branchId: payment.branchId,
        actorUserId,
        voucherType: 'RECEIPT',
        voucherDate: payment.paidAt,
        referenceNumber: payment.paymentNumber,
        narration: `Customer receipt ${payment.paymentNumber} (${payment.paymentMethod})`,
        lines: [
          {
            ledgerAccountId: cashOrBank.id,
            debitAmount: amount,
            creditAmount: 0,
            narration: `Receipt ${payment.paymentNumber}`,
          },
          {
            ledgerAccountId: debtors.id,
            debitAmount: 0,
            creditAmount: amount,
            narration: `Settlement ${payment.paymentNumber}`,
            partyType: 'CUSTOMER',
            partyId: payment.customerId,
          },
        ],
        sourceModule: 'SALES',
        sourceRecordId: payment.id,
        sourceEvent: 'SALE_PAYMENT_POSTED',
        idempotencyKey: `SALE_PAYMENT:${payment.id}`,
      });
    });

    return {
      ...voucher,
      totalDebit: toNum(voucher.totalDebit),
      totalCredit: toNum(voucher.totalCredit),
    };
  }

  async postLabOrderExpense(
    organizationId: string,
    actorUserId: string,
    labOrderId: string,
  ) {
    const voucher = await this.prisma.$transaction(async (tx) => {
      const labOrder = await tx.laboratoryOrder.findFirst({
        where: { id: labOrderId, organizationId },
        include: { items: true, laboratory: true },
      });
      if (!labOrder) {
        throw new NotFoundException('Laboratory order not found.');
      }

      let totalCost = new Prisma.Decimal(0);
      for (const item of labOrder.items) {
        const lineCost = new Prisma.Decimal(item.quantity).mul(
          new Prisma.Decimal(item.unitCost),
        );
        totalCost = totalCost.plus(lineCost);
      }
      totalCost = totalCost.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      if (totalCost.lte(0)) {
        throw new BadRequestException(
          'Laboratory order has zero total cost; cannot post expense voucher.',
        );
      }

      const labExp = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.LAB_EXPENSES,
      );
      const creditors = await this.coaService.resolveSystemLedgerTx(
        tx,
        organizationId,
        SYSTEM_LEDGER_CODES.SUNDRY_CREDITORS,
      );

      return this.postVoucherTx(tx, {
        organizationId,
        branchId: labOrder.branchId,
        actorUserId,
        voucherType: 'JOURNAL',
        voucherDate: labOrder.actualReturnDate ?? labOrder.updatedAt,
        referenceNumber: labOrder.labOrderNumber,
        narration: `Lab processing cost for ${labOrder.labOrderNumber} (${labOrder.laboratory.name})`,
        lines: [
          {
            ledgerAccountId: labExp.id,
            debitAmount: totalCost,
            creditAmount: 0,
            narration: `Lab order ${labOrder.labOrderNumber}`,
          },
          {
            ledgerAccountId: creditors.id,
            debitAmount: 0,
            creditAmount: totalCost,
            narration: `Payable to lab ${labOrder.laboratory.name}`,
          },
        ],
        sourceModule: 'SPECTACLE_LABS',
        sourceRecordId: labOrder.id,
        sourceEvent: 'LAB_ORDER_EXPENSE_POSTED',
        idempotencyKey: `LAB_ORDER:${labOrder.id}`,
      });
    });

    return {
      ...voucher,
      totalDebit: toNum(voucher.totalDebit),
      totalCredit: toNum(voucher.totalCredit),
    };
  }
}
