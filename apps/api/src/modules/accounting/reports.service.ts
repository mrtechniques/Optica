import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, VoucherType } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  parseDateOnly,
  SYSTEM_LEDGER_CODES,
  toNum,
} from './accounting-helpers';

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardSummary(organizationId: string, branchId?: string) {
    const voucherFilter: Prisma.AccountingVoucherWhereInput = {
      organizationId,
      status: 'POSTED',
      ...(branchId ? { branchId } : {}),
    };

    const [
      postedVouchersCount,
      draftVouchersCount,
      pendingApprovalCount,
      recentVouchers,
      ledgers,
      gstRows,
      bankAccountsCount,
      fixedAssetsCount,
    ] = await Promise.all([
      this.prisma.accountingVoucher.count({ where: voucherFilter }),
      this.prisma.accountingVoucher.count({
        where: {
          organizationId,
          status: 'DRAFT',
          ...(branchId ? { branchId } : {}),
        },
      }),
      this.prisma.accountingVoucher.count({
        where: {
          organizationId,
          status: 'PENDING_APPROVAL',
          ...(branchId ? { branchId } : {}),
        },
      }),
      this.prisma.accountingVoucher.findMany({
        where: { organizationId, ...(branchId ? { branchId } : {}) },
        orderBy: [{ voucherDate: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        select: {
          id: true,
          voucherNumber: true,
          voucherType: true,
          status: true,
          voucherDate: true,
          totalDebit: true,
          narration: true,
        },
      }),
      this.prisma.ledgerAccount.findMany({
        where: {
          organizationId,
          systemCode: {
            in: [
              SYSTEM_LEDGER_CODES.CASH_IN_HAND,
              SYSTEM_LEDGER_CODES.BANK_DEFAULT,
              SYSTEM_LEDGER_CODES.SUNDRY_DEBTORS,
              SYSTEM_LEDGER_CODES.SUNDRY_CREDITORS,
              SYSTEM_LEDGER_CODES.SALES_REVENUE,
            ],
          },
        },
        select: { id: true, systemCode: true },
      }),
      this.prisma.gSTTransaction.findMany({
        where: { organizationId, ...(branchId ? { branchId } : {}) },
        select: { direction: true, totalTax: true },
      }),
      this.prisma.bankAccount.count({
        where: { organizationId, isActive: true },
      }),
      this.prisma.fixedAsset.count({
        where: { organizationId, status: 'ACTIVE' },
      }),
    ]);

    const ledgerIdBySys = new Map<string, string>();
    for (const l of ledgers) {
      if (l.systemCode) ledgerIdBySys.set(l.systemCode, l.id);
    }

    const lineAggs = await this.prisma.accountingVoucherLine.groupBy({
      by: ['ledgerAccountId'],
      where: {
        organizationId,
        voucher: voucherFilter,
        ledgerAccountId: { in: ledgers.map((l) => l.id) },
      },
      _sum: { debitAmount: true, creditAmount: true },
    });

    const netByLedgerId = new Map<string, Prisma.Decimal>();
    for (const a of lineAggs) {
      const dr = new Prisma.Decimal(a._sum.debitAmount ?? 0);
      const cr = new Prisma.Decimal(a._sum.creditAmount ?? 0);
      netByLedgerId.set(a.ledgerAccountId, dr.minus(cr));
    }

    const getSysBalance = (code: string, invert = false) => {
      const id = ledgerIdBySys.get(code);
      if (!id) return 0;
      const val = netByLedgerId.get(id) ?? new Prisma.Decimal(0);
      return toNum(invert ? val.neg() : val);
    };

    let outGst = new Prisma.Decimal(0);
    let inGst = new Prisma.Decimal(0);
    for (const g of gstRows) {
      if (g.direction === 'OUTPUT') outGst = outGst.plus(g.totalTax);
      else inGst = inGst.plus(g.totalTax);
    }

    return {
      kpis: {
        postedVouchersCount,
        draftVouchersCount,
        pendingApprovalCount,
        cashBalance: getSysBalance(SYSTEM_LEDGER_CODES.CASH_IN_HAND),
        bankBalance: getSysBalance(SYSTEM_LEDGER_CODES.BANK_DEFAULT),
        receivablesBalance: getSysBalance(SYSTEM_LEDGER_CODES.SUNDRY_DEBTORS),
        payablesBalance: getSysBalance(
          SYSTEM_LEDGER_CODES.SUNDRY_CREDITORS,
          true,
        ),
        salesRevenue: getSysBalance(SYSTEM_LEDGER_CODES.SALES_REVENUE, true),
        netGstPayable: toNum(outGst.minus(inGst)),
        bankAccountsCount,
        fixedAssetsCount,
      },
      recentVouchers: recentVouchers.map((v) => ({
        ...v,
        totalDebit: toNum(v.totalDebit),
      })),
    };
  }

  async getTrialBalance(
    organizationId: string,
    filters?: { fromDate?: string; toDate?: string; branchId?: string },
  ) {
    const ledgers = await this.prisma.ledgerAccount.findMany({
      where: { organizationId },
      include: { group: { select: { id: true, code: true, name: true } } },
      orderBy: { code: 'asc' },
    });

    const lineAggs = await this.prisma.accountingVoucherLine.groupBy({
      by: ['ledgerAccountId'],
      where: {
        organizationId,
        voucher: {
          organizationId,
          status: 'POSTED',
          ...(filters?.branchId ? { branchId: filters.branchId } : {}),
          ...(filters?.fromDate || filters?.toDate
            ? {
                voucherDate: {
                  ...(filters.fromDate
                    ? { gte: parseDateOnly(filters.fromDate) }
                    : {}),
                  ...(filters.toDate
                    ? { lte: parseDateOnly(filters.toDate) }
                    : {}),
                },
              }
            : {}),
        },
      },
      _sum: { debitAmount: true, creditAmount: true },
    });

    const currentFy = await this.prisma.fiscalYear.findFirst({
      where: { organizationId, isCurrent: true },
    });
    const openings = currentFy
      ? await this.prisma.ledgerOpeningBalance.findMany({
          where: { organizationId, fiscalYearId: currentFy.id },
        })
      : [];

    const openingMap = new Map<
      string,
      { dr: Prisma.Decimal; cr: Prisma.Decimal }
    >();
    for (const o of openings) {
      openingMap.set(o.ledgerAccountId, {
        dr: new Prisma.Decimal(o.debitBalance),
        cr: new Prisma.Decimal(o.creditBalance),
      });
    }

    const periodMap = new Map<
      string,
      { dr: Prisma.Decimal; cr: Prisma.Decimal }
    >();
    for (const a of lineAggs) {
      periodMap.set(a.ledgerAccountId, {
        dr: new Prisma.Decimal(a._sum.debitAmount ?? 0),
        cr: new Prisma.Decimal(a._sum.creditAmount ?? 0),
      });
    }

    let grandTotalDebit = new Prisma.Decimal(0);
    let grandTotalCredit = new Prisma.Decimal(0);

    const rows = ledgers
      .map((l) => {
        const op = openingMap.get(l.id) ?? {
          dr: new Prisma.Decimal(0),
          cr: new Prisma.Decimal(0),
        };
        const per = periodMap.get(l.id) ?? {
          dr: new Prisma.Decimal(0),
          cr: new Prisma.Decimal(0),
        };
        const totalDr = op.dr.plus(per.dr);
        const totalCr = op.cr.plus(per.cr);
        const net = totalDr.minus(totalCr);
        const closingDebit = net.gt(0) ? net : new Prisma.Decimal(0);
        const closingCredit = net.lt(0) ? net.abs() : new Prisma.Decimal(0);

        grandTotalDebit = grandTotalDebit.plus(closingDebit);
        grandTotalCredit = grandTotalCredit.plus(closingCredit);

        return {
          ledgerAccountId: l.id,
          code: l.code,
          name: l.name,
          nature: l.nature,
          subtype: l.subtype,
          groupName: l.group.name,
          openingDebit: toNum(op.dr),
          openingCredit: toNum(op.cr),
          periodDebit: toNum(per.dr),
          periodCredit: toNum(per.cr),
          closingDebit: toNum(closingDebit),
          closingCredit: toNum(closingCredit),
        };
      })
      .filter(
        (r) =>
          r.openingDebit !== 0 ||
          r.openingCredit !== 0 ||
          r.periodDebit !== 0 ||
          r.periodCredit !== 0,
      );

    return {
      rows,
      totals: {
        closingDebit: toNum(grandTotalDebit),
        closingCredit: toNum(grandTotalCredit),
        isBalanced: grandTotalDebit.equals(grandTotalCredit),
      },
    };
  }

  async getProfitAndLoss(
    organizationId: string,
    filters?: { fromDate?: string; toDate?: string; branchId?: string },
  ) {
    const tb = await this.getTrialBalance(organizationId, filters);
    const incomeRows = tb.rows
      .filter((r) => r.nature === 'INCOME')
      .map((r) => ({
        ...r,
        amount: Number((r.closingCredit - r.closingDebit).toFixed(2)),
      }));
    const expenseRows = tb.rows
      .filter((r) => r.nature === 'EXPENSE')
      .map((r) => ({
        ...r,
        amount: Number((r.closingDebit - r.closingCredit).toFixed(2)),
      }));

    let totalIncome = new Prisma.Decimal(0);
    for (const r of incomeRows) totalIncome = totalIncome.plus(r.amount);
    let totalExpense = new Prisma.Decimal(0);
    for (const r of expenseRows) totalExpense = totalExpense.plus(r.amount);

    const netProfit = totalIncome.minus(totalExpense);

    return {
      income: incomeRows,
      expenses: expenseRows,
      totals: {
        totalIncome: toNum(totalIncome),
        totalExpense: toNum(totalExpense),
        netProfit: toNum(netProfit),
      },
    };
  }

  async getBalanceSheet(
    organizationId: string,
    filters?: { toDate?: string; branchId?: string },
  ) {
    const tb = await this.getTrialBalance(organizationId, filters);
    const pnl = await this.getProfitAndLoss(organizationId, filters);

    const assets = tb.rows
      .filter((r) => r.nature === 'ASSET')
      .map((r) => ({
        ...r,
        amount: Number((r.closingDebit - r.closingCredit).toFixed(2)),
      }));
    const liabilities = tb.rows
      .filter((r) => r.nature === 'LIABILITY')
      .map((r) => ({
        ...r,
        amount: Number((r.closingCredit - r.closingDebit).toFixed(2)),
      }));
    const equity = tb.rows
      .filter((r) => r.nature === 'EQUITY')
      .map((r) => ({
        ...r,
        amount: Number((r.closingCredit - r.closingDebit).toFixed(2)),
      }));

    let totalAssets = new Prisma.Decimal(0);
    for (const a of assets) totalAssets = totalAssets.plus(a.amount);

    let totalLiabilities = new Prisma.Decimal(0);
    for (const l of liabilities)
      totalLiabilities = totalLiabilities.plus(l.amount);

    let totalEquity = new Prisma.Decimal(pnl.totals.netProfit);
    for (const e of equity) totalEquity = totalEquity.plus(e.amount);

    const totalLiabilitiesAndEquity = totalLiabilities.plus(totalEquity);

    return {
      assets,
      liabilities,
      equity,
      currentPeriodProfit: pnl.totals.netProfit,
      totals: {
        totalAssets: toNum(totalAssets),
        totalLiabilities: toNum(totalLiabilities),
        totalEquity: toNum(totalEquity),
        totalLiabilitiesAndEquity: toNum(totalLiabilitiesAndEquity),
        isBalanced: totalAssets.equals(totalLiabilitiesAndEquity),
      },
    };
  }

  async getCashFlow(
    organizationId: string,
    filters?: { fromDate?: string; toDate?: string; branchId?: string },
  ) {
    const cashBankLedgers = await this.prisma.ledgerAccount.findMany({
      where: {
        organizationId,
        subtype: { in: ['CASH', 'BANK'] },
      },
      select: { id: true, code: true, name: true, subtype: true },
    });

    const ledgerIds = cashBankLedgers.map((l) => l.id);
    const lines = await this.prisma.accountingVoucherLine.findMany({
      where: {
        organizationId,
        ledgerAccountId: { in: ledgerIds },
        voucher: {
          organizationId,
          status: 'POSTED',
          ...(filters?.branchId ? { branchId: filters.branchId } : {}),
          ...(filters?.fromDate || filters?.toDate
            ? {
                voucherDate: {
                  ...(filters.fromDate
                    ? { gte: parseDateOnly(filters.fromDate) }
                    : {}),
                  ...(filters.toDate
                    ? { lte: parseDateOnly(filters.toDate) }
                    : {}),
                },
              }
            : {}),
        },
      },
      include: {
        ledgerAccount: {
          select: { id: true, code: true, name: true, subtype: true },
        },
        voucher: {
          select: {
            id: true,
            voucherNumber: true,
            voucherType: true,
            voucherDate: true,
            narration: true,
          },
        },
      },
      orderBy: [{ voucher: { voucherDate: 'desc' } }],
      take: 300,
    });

    let totalInflow = new Prisma.Decimal(0);
    let totalOutflow = new Prisma.Decimal(0);
    for (const l of lines) {
      totalInflow = totalInflow.plus(l.debitAmount);
      totalOutflow = totalOutflow.plus(l.creditAmount);
    }

    return {
      summary: {
        totalInflow: toNum(totalInflow),
        totalOutflow: toNum(totalOutflow),
        netCashFlow: toNum(totalInflow.minus(totalOutflow)),
      },
      entries: lines.map((l) => ({
        id: l.id,
        voucherId: l.voucher.id,
        voucherNumber: l.voucher.voucherNumber,
        voucherType: l.voucher.voucherType,
        voucherDate: l.voucher.voucherDate,
        ledgerCode: l.ledgerAccount.code,
        ledgerName: l.ledgerAccount.name,
        inflow: toNum(l.debitAmount),
        outflow: toNum(l.creditAmount),
        narration: l.narration ?? l.voucher.narration,
      })),
    };
  }

  async getLedgerStatement(
    organizationId: string,
    ledgerAccountId: string,
    filters?: { fromDate?: string; toDate?: string; branchId?: string },
  ) {
    const ledger = await this.prisma.ledgerAccount.findFirst({
      where: { id: ledgerAccountId, organizationId },
      include: { group: { select: { id: true, code: true, name: true } } },
    });
    if (!ledger) {
      throw new NotFoundException('Ledger account not found.');
    }

    const lines = await this.prisma.accountingVoucherLine.findMany({
      where: {
        organizationId,
        ledgerAccountId,
        voucher: {
          organizationId,
          status: 'POSTED',
          ...(filters?.branchId ? { branchId: filters.branchId } : {}),
          ...(filters?.fromDate || filters?.toDate
            ? {
                voucherDate: {
                  ...(filters.fromDate
                    ? { gte: parseDateOnly(filters.fromDate) }
                    : {}),
                  ...(filters.toDate
                    ? { lte: parseDateOnly(filters.toDate) }
                    : {}),
                },
              }
            : {}),
        },
      },
      include: {
        voucher: {
          select: {
            id: true,
            voucherNumber: true,
            voucherType: true,
            voucherDate: true,
            referenceNumber: true,
            narration: true,
          },
        },
      },
      orderBy: [{ voucher: { voucherDate: 'asc' } }, { createdAt: 'asc' }],
    });

    let running = new Prisma.Decimal(0);
    let totalDebit = new Prisma.Decimal(0);
    let totalCredit = new Prisma.Decimal(0);

    const entries = lines.map((l) => {
      const dr = new Prisma.Decimal(l.debitAmount);
      const cr = new Prisma.Decimal(l.creditAmount);
      totalDebit = totalDebit.plus(dr);
      totalCredit = totalCredit.plus(cr);
      running = running.plus(dr).minus(cr);
      return {
        id: l.id,
        voucherId: l.voucher.id,
        voucherNumber: l.voucher.voucherNumber,
        voucherType: l.voucher.voucherType,
        voucherDate: l.voucher.voucherDate,
        referenceNumber: l.voucher.referenceNumber,
        narration: l.narration ?? l.voucher.narration,
        debitAmount: toNum(dr),
        creditAmount: toNum(cr),
        runningBalance: toNum(running),
      };
    });

    return {
      ledger,
      totals: {
        totalDebit: toNum(totalDebit),
        totalCredit: toNum(totalCredit),
        closingBalance: toNum(running),
      },
      entries,
    };
  }

  async getDayBook(
    organizationId: string,
    filters?: {
      fromDate?: string;
      toDate?: string;
      branchId?: string;
      voucherType?: VoucherType;
    },
  ) {
    const vouchers = await this.prisma.accountingVoucher.findMany({
      where: {
        organizationId,
        status: 'POSTED',
        ...(filters?.branchId ? { branchId: filters.branchId } : {}),
        ...(filters?.voucherType ? { voucherType: filters.voucherType } : {}),
        ...(filters?.fromDate || filters?.toDate
          ? {
              voucherDate: {
                ...(filters.fromDate
                  ? { gte: parseDateOnly(filters.fromDate) }
                  : {}),
                ...(filters.toDate
                  ? { lte: parseDateOnly(filters.toDate) }
                  : {}),
              },
            }
          : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        lines: {
          include: {
            ledgerAccount: { select: { id: true, code: true, name: true } },
          },
        },
      },
      orderBy: [{ voucherDate: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });

    return vouchers.map((v) => ({
      ...v,
      totalDebit: toNum(v.totalDebit),
      totalCredit: toNum(v.totalCredit),
      lines: v.lines.map((l) => ({
        ...l,
        debitAmount: toNum(l.debitAmount),
        creditAmount: toNum(l.creditAmount),
      })),
    }));
  }

  async getReceivablesAging(organizationId: string, branchId?: string) {
    const sales = await this.prisma.sale.findMany({
      where: {
        organizationId,
        ...(branchId ? { branchId } : {}),
        balanceDue: { gt: 0 },
        status: { not: 'CANCELLED' },
      },
      include: {
        customer: {
          select: { id: true, displayName: true, primaryPhone: true },
        },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { createdAt: 'asc' },
      take: 300,
    });

    const now = Date.now();
    const buckets = { d0_30: 0, d31_60: 0, d61_90: 0, d90Plus: 0, total: 0 };

    const items = sales.map((s) => {
      const due = toNum(s.balanceDue);
      const ageDays = Math.max(
        0,
        Math.floor((now - s.createdAt.getTime()) / (1000 * 60 * 60 * 24)),
      );
      if (ageDays <= 30)
        buckets.d0_30 = Number((buckets.d0_30 + due).toFixed(2));
      else if (ageDays <= 60)
        buckets.d31_60 = Number((buckets.d31_60 + due).toFixed(2));
      else if (ageDays <= 90)
        buckets.d61_90 = Number((buckets.d61_90 + due).toFixed(2));
      else buckets.d90Plus = Number((buckets.d90Plus + due).toFixed(2));
      buckets.total = Number((buckets.total + due).toFixed(2));

      return {
        saleId: s.id,
        saleNumber: s.saleNumber,
        saleDate: s.createdAt,
        customerName:
          s.customer?.displayName ?? s.walkInName ?? 'Walk-in Customer',
        customerPhone: s.customer?.primaryPhone ?? s.walkInPhone ?? null,
        branchName: s.branch.name,
        grandTotal: toNum(s.grandTotal),
        paidAmount: toNum(s.paidAmount),
        balanceDue: due,
        ageDays,
      };
    });

    return { buckets, items };
  }

  async getPayablesAging(organizationId: string, branchId?: string) {
    const invoices = await this.prisma.supplierInvoice.findMany({
      where: {
        organizationId,
        ...(branchId ? { branchId } : {}),
        status: { in: ['RECORDED', 'VERIFIED'] },
      },
      include: {
        supplier: {
          select: { id: true, supplierName: true, supplierCode: true },
        },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { invoiceDate: 'asc' },
      take: 300,
    });

    const now = Date.now();
    const buckets = { d0_30: 0, d31_60: 0, d61_90: 0, d90Plus: 0, total: 0 };

    const items = invoices.map((inv) => {
      const amount = toNum(inv.grandTotal);
      const refTime = (inv.dueDate ?? inv.invoiceDate).getTime();
      const ageDays = Math.max(
        0,
        Math.floor((now - refTime) / (1000 * 60 * 60 * 24)),
      );
      if (ageDays <= 30)
        buckets.d0_30 = Number((buckets.d0_30 + amount).toFixed(2));
      else if (ageDays <= 60)
        buckets.d31_60 = Number((buckets.d31_60 + amount).toFixed(2));
      else if (ageDays <= 90)
        buckets.d61_90 = Number((buckets.d61_90 + amount).toFixed(2));
      else buckets.d90Plus = Number((buckets.d90Plus + amount).toFixed(2));
      buckets.total = Number((buckets.total + amount).toFixed(2));

      return {
        supplierInvoiceId: inv.id,
        supplierInvoiceNumber: inv.supplierInvoiceNumber,
        invoiceDate: inv.invoiceDate,
        dueDate: inv.dueDate,
        supplierName: inv.supplier.supplierName,
        supplierCode: inv.supplier.supplierCode,
        branchName: inv.branch.name,
        grandTotal: amount,
        status: inv.status,
        accountingExportStatus: inv.accountingExportStatus,
        ageDays,
      };
    });

    return { buckets, items };
  }

  async getAuditLogs(organizationId: string) {
    return this.prisma.auditLog.findMany({
      where: {
        organizationId,
        action: { startsWith: 'accounting.' },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
  }
}
