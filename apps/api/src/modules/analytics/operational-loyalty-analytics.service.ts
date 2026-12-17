import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class OperationalLoyaltyAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getLoyaltyAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [accountAgg, ledgerByType, activeAccountsCount] = await Promise.all([
      this.prisma.loyaltyAccount.aggregate({
        where: { organizationId },
        _sum: {
          pointsBalance: true,
          lifetimeEarned: true,
          lifetimeRedeemed: true,
        },
        _count: { _all: true },
      }),
      this.prisma.loyaltyLedgerEntry.groupBy({
        by: ['transactionType'],
        where: {
          organizationId,
          ...branchFilter,
          createdAt: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
        _sum: { pointsCredited: true, pointsDebited: true },
      }),
      this.prisma.loyaltyAccount.count({
        where: { organizationId, status: 'ACTIVE' },
      }),
    ]);

    return {
      sourceOfTruth: 'MODULE_18_LOYALTY_LEDGER',
      period: {
        preset: range.preset,
        fromDate: range.fromIso,
        toDate: range.toIso,
      },
      summary: {
        totalAccounts: accountAgg._count._all,
        activeAccountsCount,
        currentPointsBalance: toNum(accountAgg._sum.pointsBalance),
        lifetimePointsEarned: toNum(accountAgg._sum.lifetimeEarned),
        lifetimePointsRedeemed: toNum(accountAgg._sum.lifetimeRedeemed),
      },
      periodMovements: ledgerByType.map((entry) => ({
        entryType: entry.transactionType,
        count: entry._count._all,
        pointsDelta:
          toNum(entry._sum.pointsCredited) - toNum(entry._sum.pointsDebited),
      })),
    };
  }

  async getOperationalAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [notificationsByStatus, importJobs, exportJobs, storageUsage] =
      await Promise.all([
        this.prisma.notification.groupBy({
          by: ['status'],
          where: {
            organizationId,
            ...branchFilter,
            createdAt: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
        }),
        this.prisma.dataImportJob.groupBy({
          by: ['status'],
          where: {
            organizationId,
            createdAt: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
        }),
        this.prisma.dataExportJob.groupBy({
          by: ['status'],
          where: {
            organizationId,
            createdAt: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
        }),
        this.prisma.documentStorageUsage.findUnique({
          where: { organizationId },
          select: {
            usedBytes: true,
            reservedBytes: true,
            archivedBytes: true,
            fileCount: true,
          },
        }),
      ]);

    const notifMap: Record<string, number> = {};
    let totalNotifications = 0;
    for (const n of notificationsByStatus) {
      notifMap[n.status] = n._count._all;
      totalNotifications += n._count._all;
    }

    return {
      period: {
        preset: range.preset,
        fromDate: range.fromIso,
        toDate: range.toIso,
      },
      notifications: {
        total: totalNotifications,
        byStatus: notifMap,
      },
      dataManagementJobs: {
        importsByStatus: importJobs.map((j) => ({
          status: j.status,
          count: j._count._all,
        })),
        exportsByStatus: exportJobs.map((j) => ({
          status: j.status,
          count: j._count._all,
        })),
      },
      documentStorage: storageUsage
        ? {
            usedBytes: Number(storageUsage.usedBytes),
            reservedBytes: Number(storageUsage.reservedBytes),
            archivedBytes: Number(storageUsage.archivedBytes),
            fileCount: storageUsage.fileCount,
          }
        : {
            usedBytes: 0,
            reservedBytes: 0,
            archivedBytes: 0,
            fileCount: 0,
          },
    };
  }
}
