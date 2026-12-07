import { Injectable } from '@nestjs/common';
import { GstService } from '../accounting/gst.service';
import { ReportsService as AccountingReportsService } from '../accounting/reports.service';
import { ResolvedDateRange } from './analytics-helpers';

@Injectable()
export class FinancialAnalyticsService {
  constructor(
    private readonly accountingReports: AccountingReportsService,
    private readonly gstService: GstService,
  ) {}

  async getFinancialAnalytics(
    organizationId: string,
    branchId: string | undefined,
    range: ResolvedDateRange,
    includeSensitive: boolean,
  ) {
    const [pnl, balanceSheet, cashFlow, gstSummary, receivables, payables] =
      await Promise.all([
        this.accountingReports.getProfitAndLoss(organizationId, {
          fromDate: range.fromIso,
          toDate: range.toIso,
          branchId,
        }),
        this.accountingReports.getBalanceSheet(organizationId, {
          toDate: range.toIso,
          branchId,
        }),
        this.accountingReports.getCashFlow(organizationId, {
          fromDate: range.fromIso,
          toDate: range.toIso,
          branchId,
        }),
        this.gstService.getSummary(organizationId, {
          fromDate: range.fromIso,
          toDate: range.toIso,
          branchId,
        }),
        this.accountingReports.getReceivablesAging(organizationId, branchId),
        this.accountingReports.getPayablesAging(organizationId, branchId),
      ]);

    const revenue = pnl.totals.totalIncome;
    const expenses = pnl.totals.totalExpense;
    const netProfit = pnl.totals.netProfit;

    return {
      sourceOfTruth: 'MODULE_10_POSTED_ACCOUNTING_VOUCHERS',
      summary: {
        accountingRevenue: revenue,
        operatingExpenses: includeSensitive ? expenses : null,
        netProfit: includeSensitive ? netProfit : null,
        netMarginPct:
          includeSensitive && revenue > 0
            ? Number(((netProfit / revenue) * 100).toFixed(2))
            : null,
        netCashFlow: includeSensitive ? cashFlow.summary.netCashFlow : null,
        totalAssets: includeSensitive ? balanceSheet.totals.totalAssets : null,
        totalLiabilities: includeSensitive
          ? balanceSheet.totals.totalLiabilities
          : null,
        balanceSheetBalanced: balanceSheet.totals.isBalanced,
        receivablesTotal: receivables.buckets.total,
        payablesTotal: payables.buckets.total,
        netGstPayable: gstSummary.netPayable.totalTax,
      },
      gst: gstSummary,
      receivablesBuckets: receivables.buckets,
      payablesBuckets: payables.buckets,
      ...(includeSensitive
        ? {
            profitAndLoss: pnl,
            cashFlowSummary: cashFlow.summary,
          }
        : {}),
    };
  }
}
