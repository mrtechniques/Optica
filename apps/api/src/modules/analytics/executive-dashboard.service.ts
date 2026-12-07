import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ReportsService as AccountingReportsService } from '../accounting/reports.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';
import { BranchStaffAnalyticsService } from './branch-staff-analytics.service';
import { ClinicAnalyticsService } from './clinic-analytics.service';
import { InventoryAnalyticsService } from './inventory-analytics.service';
import { SalesAnalyticsService } from './sales-analytics.service';
import { SpectacleAnalyticsService } from './spectacle-analytics.service';

@Injectable()
export class ExecutiveDashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accountingReports: AccountingReportsService,
    private readonly salesAnalytics: SalesAnalyticsService,
    private readonly inventoryAnalytics: InventoryAnalyticsService,
    private readonly clinicAnalytics: ClinicAnalyticsService,
    private readonly spectacleAnalytics: SpectacleAnalyticsService,
    private readonly branchStaffAnalytics: BranchStaffAnalyticsService,
  ) {}

  async getExecutiveDashboard(
    organizationId: string,
    branchIds: string[] | null,
    singleBranchId: string | undefined,
    range: ResolvedDateRange,
    includeSensitiveFinance: boolean,
  ) {
    const [
      acctDash,
      pnl,
      sales,
      inventory,
      clinic,
      spectacles,
      branches,
      recentSales,
      recentPayments,
    ] = await Promise.all([
      this.accountingReports.getDashboardSummary(
        organizationId,
        singleBranchId,
      ),
      this.accountingReports.getProfitAndLoss(organizationId, {
        fromDate: range.fromIso,
        toDate: range.toIso,
        branchId: singleBranchId,
      }),
      this.salesAnalytics.getSalesAnalytics(organizationId, branchIds, range),
      this.inventoryAnalytics.getInventoryAnalytics(
        organizationId,
        branchIds,
        range,
      ),
      this.clinicAnalytics.getClinicAnalytics(organizationId, branchIds, range),
      this.spectacleAnalytics.getSpectacleAnalytics(
        organizationId,
        branchIds,
        range,
      ),
      this.branchStaffAnalytics.getBranchComparison(
        organizationId,
        branchIds,
        range,
      ),
      this.prisma.sale.findMany({
        where: {
          organizationId,
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: {
          id: true,
          saleNumber: true,
          grandTotal: true,
          status: true,
          createdAt: true,
        },
      }),
      this.prisma.salePayment.findMany({
        where: {
          organizationId,
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
        },
        orderBy: { paidAt: 'desc' },
        take: 6,
        select: {
          id: true,
          paymentNumber: true,
          paymentMethod: true,
          amount: true,
          paidAt: true,
        },
      }),
    ]);

    return {
      period: {
        preset: range.preset,
        fromDate: range.fromIso,
        toDate: range.toIso,
      },
      financialKpis: {
        accountingRevenue: pnl.totals.totalIncome,
        operatingExpenses: includeSensitiveFinance
          ? pnl.totals.totalExpense
          : null,
        netProfit: includeSensitiveFinance ? pnl.totals.netProfit : null,
        cashBalance: includeSensitiveFinance ? acctDash.kpis.cashBalance : null,
        bankBalance: includeSensitiveFinance ? acctDash.kpis.bankBalance : null,
        receivablesBalance: acctDash.kpis.receivablesBalance,
        payablesBalance: acctDash.kpis.payablesBalance,
        netGstPayable: acctDash.kpis.netGstPayable,
      },
      salesKpis: sales.summary,
      inventoryKpis: inventory.summary,
      clinicKpis: clinic.summary,
      spectacleOrderKpis: spectacles.summary,
      visualizations: {
        salesTrend: sales.dailyTrend,
        salesByProductType: sales.byProductType,
        paymentDistribution: sales.byPaymentMethod,
        branchComparison: branches.branches,
        clinicTrend: clinic.dailyTrend,
        spectaclePipeline: spectacles.statusCounts,
      },
      recentActivity: {
        recentSales: recentSales.map((s) => ({
          ...s,
          grandTotal: toNum(s.grandTotal),
        })),
        recentPayments: recentPayments.map((p) => ({
          ...p,
          amount: toNum(p.amount),
        })),
      },
    };
  }

  async getPilotOperations(organizationId: string, branchIds: string[] | null) {
    const now = new Date();
    const todayStart = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        0,
        0,
        0,
        0,
      ),
    );
    const todayEnd = new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate(),
        23,
        59,
        59,
        999,
      ),
    );
    const thirtyDaysOut = new Date(todayEnd.getTime() + 30 * 86_400_000);
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [
      todaySalesAgg,
      todayPaymentsAgg,
      outstandingAgg,
      inventoryRows,
      expiringBatchesCount,
      pendingPoCount,
      pendingSpectacleCount,
      labDelaysCount,
      todaysAppointmentsCount,
      pendingPaymentsCount,
      failedNotificationsCount,
    ] = await Promise.all([
      this.prisma.sale.aggregate({
        where: {
          organizationId,
          ...branchFilter,
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          createdAt: { gte: todayStart, lte: todayEnd },
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
      }),
      this.prisma.salePayment.aggregate({
        where: {
          organizationId,
          ...branchFilter,
          status: 'RECORDED',
          paidAt: { gte: todayStart, lte: todayEnd },
        },
        _sum: { amount: true },
      }),
      this.prisma.sale.aggregate({
        where: {
          organizationId,
          ...branchFilter,
          balanceDue: { gt: 0 },
          status: { notIn: ['CANCELLED', 'VOIDED'] },
        },
        _sum: { balanceDue: true },
      }),
      this.prisma.branchInventory.findMany({
        where: { organizationId, ...branchFilter, isActive: true },
        select: { availableQuantity: true, reorderLevel: true },
      }),
      this.prisma.inventoryBatch.count({
        where: {
          organizationId,
          ...branchFilter,
          quantityAvailable: { gt: 0 },
          expiryDate: { gte: todayStart, lte: thirtyDaysOut },
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          organizationId,
          ...branchFilter,
          status: {
            in: ['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'PARTIALLY_RECEIVED'],
          },
        },
      }),
      this.prisma.spectacleOrder.count({
        where: {
          organizationId,
          ...branchFilter,
          deletedAt: null,
          status: { notIn: ['DELIVERED', 'CANCELLED'] },
        },
      }),
      this.prisma.laboratoryOrder.count({
        where: {
          organizationId,
          ...branchFilter,
          expectedReturnDate: { lt: todayStart },
          status: { notIn: ['RECEIVED', 'CANCELLED'] },
        },
      }),
      this.prisma.appointment.count({
        where: {
          organizationId,
          ...branchFilter,
          appointmentDate: { gte: todayStart, lte: todayEnd },
          status: { not: 'CANCELLED' },
        },
      }),
      this.prisma.sale.count({
        where: {
          organizationId,
          ...branchFilter,
          balanceDue: { gt: 0 },
          status: { notIn: ['CANCELLED', 'VOIDED'] },
        },
      }),
      this.prisma.notification.count({
        where: {
          organizationId,
          ...branchFilter,
          status: { in: ['FAILED', 'RETRY_PENDING'] },
        },
      }),
    ]);

    let lowStockAlertsCount = 0;
    for (const row of inventoryRows) {
      const avail = toNum(row.availableQuantity);
      const reorder = toNum(row.reorderLevel);
      if (avail <= 0 || (reorder > 0 && avail <= reorder)) {
        lowStockAlertsCount += 1;
      }
    }

    return {
      date: todayStart.toISOString().slice(0, 10),
      dailySalesCount: todaySalesAgg._count._all,
      dailySalesAmount: toNum(todaySalesAgg._sum.grandTotal),
      dailyCollectionsAmount: toNum(todayPaymentsAgg._sum.amount),
      outstandingCustomerBalances: toNum(outstandingAgg._sum.balanceDue),
      lowStockAlertsCount,
      expiringStockCount: expiringBatchesCount,
      pendingPurchaseOrdersCount: pendingPoCount,
      pendingSpectacleOrdersCount: pendingSpectacleCount,
      labDelaysCount,
      todaysAppointmentsCount,
      pendingPaymentsCount,
      failedNotificationsCount,
    };
  }
}
