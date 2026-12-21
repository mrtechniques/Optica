import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class PlatformAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboardSummary() {
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const oneDayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const fourteenDaysAhead = new Date(
      now.getTime() + 14 * 24 * 60 * 60 * 1000,
    );

    const [
      totalOrganizations,
      activeOrganizations,
      suspendedOrganizations,
      totalBranches,
      totalTenantUsers,
      totalPlatformAdmins,
      enabledModules,
      trialSubscriptions,
      activeSubscriptions,
      expiredSubscriptions,
      expiringSoonSubscriptions,
      storageAgg,
      failedNotifications24h,
      failedReports24h,
      failedImports24h,
      failedExports24h,
      invoicesLast30Days,
      patientsLast30Days,
      notificationsLast7Days,
      activeSupportSessions,
      recentAuditLogs,
    ] = await Promise.all([
      this.prisma.organization.count(),
      this.prisma.organization.count({ where: { status: 'ACTIVE' } }),
      this.prisma.organization.count({ where: { status: 'SUSPENDED' } }),
      this.prisma.branch.count({ where: { isActive: true } }),
      this.prisma.organizationMembership.count({ where: { status: 'ACTIVE' } }),
      this.prisma.platformAdministrator.count({ where: { status: 'ACTIVE' } }),
      this.prisma.platformModule.count({ where: { isActiveGlobally: true } }),
      this.prisma.subscription.count({ where: { status: 'TRIAL' } }),
      this.prisma.subscription.count({ where: { status: 'ACTIVE' } }),
      this.prisma.subscription.count({ where: { status: 'EXPIRED' } }),
      this.prisma.subscription.count({
        where: {
          status: { in: ['ACTIVE', 'TRIAL'] },
          currentPeriodEnd: { gte: now, lte: fourteenDaysAhead },
        },
      }),
      this.prisma.documentStorageUsage.aggregate({
        _sum: { usedBytes: true, fileCount: true },
      }),
      this.prisma.notification.count({
        where: { status: 'FAILED', createdAt: { gte: oneDayAgo } },
      }),
      this.prisma.reportExportJob.count({
        where: { status: 'FAILED', createdAt: { gte: oneDayAgo } },
      }),
      this.prisma.dataImportJob.count({
        where: { status: 'FAILED', createdAt: { gte: oneDayAgo } },
      }),
      this.prisma.dataExportJob.count({
        where: { status: 'FAILED', createdAt: { gte: oneDayAgo } },
      }),
      this.prisma.salesInvoice.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.patient.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      this.prisma.notification.count({
        where: { createdAt: { gte: sevenDaysAgo } },
      }),
      this.prisma.platformSupportRequest.count({
        where: { status: 'APPROVED', expiresAt: { gt: now } },
      }),
      this.prisma.platformAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          actorEmail: true,
          actorRole: true,
          action: true,
          resourceType: true,
          organizationId: true,
          createdAt: true,
        },
      }),
    ]);

    return {
      generatedAt: now.toISOString(),
      tenants: {
        totalOrganizations,
        activeOrganizations,
        suspendedOrganizations,
        trialOrganizations: trialSubscriptions,
        totalBranches,
        totalTenantUsers,
      },
      subscriptions: {
        trial: trialSubscriptions,
        active: activeSubscriptions,
        expired: expiredSubscriptions,
        expiringSoon: expiringSoonSubscriptions,
      },
      platform: {
        totalPlatformAdmins,
        activeSupportSessions,
        enabledModules,
      },
      storage: {
        usedBytes: Number(storageAgg._sum.usedBytes ?? 0),
        fileCount: storageAgg._sum.fileCount ?? 0,
      },
      activity: {
        invoicesLast30Days,
        patientsLast30Days,
        notificationsLast7Days,
        backgroundJobFailures24h:
          failedNotifications24h +
          failedReports24h +
          failedImports24h +
          failedExports24h,
      },
      recentAuditLogs,
    };
  }

  async getPlatformAnalytics() {
    const [moduleAdoption, orgBreakdown] = await Promise.all([
      this.prisma.moduleActivation.groupBy({
        by: ['moduleKey', 'isEnabled'],
        _count: { _all: true },
      }),
      this.prisma.organization.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true,
          name: true,
          status: true,
          createdAt: true,
          _count: {
            select: {
              branches: true,
              memberships: true,
              salesInvoices: true,
              appointments: true,
            },
          },
        },
      }),
    ]);

    const adoptionByModule = new Map<
      string,
      { moduleKey: string; enabledCount: number; disabledCount: number }
    >();
    for (const row of moduleAdoption) {
      const entry = adoptionByModule.get(row.moduleKey) ?? {
        moduleKey: row.moduleKey,
        enabledCount: 0,
        disabledCount: 0,
      };
      if (row.isEnabled) {
        entry.enabledCount += row._count._all;
      } else {
        entry.disabledCount += row._count._all;
      }
      adoptionByModule.set(row.moduleKey, entry);
    }

    return {
      moduleAdoption: Array.from(adoptionByModule.values()),
      topOrganizations: orgBreakdown.map((o) => ({
        id: o.id,
        name: o.name,
        status: o.status,
        createdAt: o.createdAt,
        branches: o._count.branches,
        users: o._count.memberships,
        invoices: o._count.salesInvoices,
        appointments: o._count.appointments,
      })),
    };
  }
}
