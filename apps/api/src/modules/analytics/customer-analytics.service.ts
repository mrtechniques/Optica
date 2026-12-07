import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class CustomerAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCustomerAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const [
      totalCustomers,
      newCustomers,
      familyAccountHolders,
      consents,
      salesInPeriod,
      outstandingAgg,
    ] = await Promise.all([
      this.prisma.customer.count({
        where: { organizationId, deletedAt: null },
      }),
      this.prisma.customer.count({
        where: {
          organizationId,
          deletedAt: null,
          createdAt: { gte: range.from, lte: range.to },
        },
      }),
      this.prisma.customer.count({
        where: {
          organizationId,
          deletedAt: null,
          primaryAccountHolderId: { not: null },
        },
      }),
      this.prisma.customerConsent.groupBy({
        by: ['marketingConsentStatus'],
        where: { organizationId },
        _count: { _all: true },
      }),
      this.prisma.sale.groupBy({
        by: ['customerId'],
        where: {
          organizationId,
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
          customerId: { not: null },
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          createdAt: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
      }),
      this.prisma.sale.aggregate({
        where: {
          organizationId,
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
          balanceDue: { gt: 0 },
          status: { not: 'CANCELLED' },
        },
        _sum: { balanceDue: true },
      }),
    ]);

    let repeatBuyers = 0;
    let totalCustomerSpend = 0;
    for (const s of salesInPeriod) {
      if ((s._count?._all ?? 0) > 1) repeatBuyers += 1;
      totalCustomerSpend = Number(
        (totalCustomerSpend + toNum(s._sum?.grandTotal)).toFixed(2),
      );
    }

    const activeBuyers = salesInPeriod.length;
    const consentSummary: Record<string, number> = {};
    for (const c of consents) {
      consentSummary[c.marketingConsentStatus] = c._count._all;
    }

    return {
      summary: {
        totalCustomers,
        newCustomersInPeriod: newCustomers,
        activeBuyingCustomers: activeBuyers,
        repeatCustomersCount: repeatBuyers,
        repeatPurchaseRatePct:
          activeBuyers > 0
            ? Number(((repeatBuyers / activeBuyers) * 100).toFixed(2))
            : 0,
        averageCustomerSpend:
          activeBuyers > 0
            ? Number((totalCustomerSpend / activeBuyers).toFixed(2))
            : 0,
        clvMethodology: 'PERIOD_ATTRIBUTED_CUSTOMER_SPEND_DIV_ACTIVE_BUYERS',
        familyAccountHoldersCount: familyAccountHolders,
        outstandingReceivables: toNum(outstandingAgg._sum.balanceDue),
      },
      consentSummary,
    };
  }
}
