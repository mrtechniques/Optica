import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class SpectacleAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSpectacleAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [orders, labOrders, qcFailures, remakesCount, warrantiesCount] =
      await Promise.all([
        this.prisma.spectacleOrder.findMany({
          where: {
            organizationId,
            ...branchFilter,
            deletedAt: null,
            orderDate: { gte: range.from, lte: range.to },
          },
          select: {
            id: true,
            status: true,
            orderType: true,
            orderDate: true,
            deliveryDate: true,
          },
        }),
        this.prisma.laboratoryOrder.findMany({
          where: {
            organizationId,
            ...branchFilter,
            createdAt: { gte: range.from, lte: range.to },
          },
          select: {
            id: true,
            labId: true,
            status: true,
            dispatchDate: true,
            actualReturnDate: true,
            laboratory: { select: { name: true, laboratoryCode: true } },
            items: { select: { rejectedQuantity: true } },
          },
        }),
        this.prisma.spectacleQualityInspection.count({
          where: {
            organizationId,
            ...branchFilter,
            overallStatus: 'FAILED',
            inspectionDate: { gte: range.from, lte: range.to },
          },
        }),
        this.prisma.spectacleRemake.count({
          where: {
            organizationId,
            createdAt: { gte: range.from, lte: range.to },
          },
        }),
        this.prisma.spectacleWarranty.count({
          where: {
            organizationId,
            createdAt: { gte: range.from, lte: range.to },
          },
        }),
      ]);

    const statusCounts: Record<string, number> = {};
    let deliveredTurnaroundDaysSum = 0;
    let deliveredWithDates = 0;

    for (const o of orders) {
      statusCounts[o.status] = (statusCounts[o.status] ?? 0) + 1;
      if (o.deliveryDate) {
        const days = Math.max(
          0,
          (o.deliveryDate.getTime() - o.orderDate.getTime()) / 86_400_000,
        );
        deliveredTurnaroundDaysSum += days;
        deliveredWithDates += 1;
      }
    }

    const labMap = new Map<
      string,
      {
        labId: string;
        labName: string;
        ordersCount: number;
        rejectedItems: number;
        avgTurnaroundDays: number;
        _daysSum: number;
        _completedCount: number;
      }
    >();

    for (const lo of labOrders) {
      const entry = labMap.get(lo.labId) ?? {
        labId: lo.labId,
        labName: lo.laboratory.name,
        ordersCount: 0,
        rejectedItems: 0,
        avgTurnaroundDays: 0,
        _daysSum: 0,
        _completedCount: 0,
      };
      entry.ordersCount += 1;
      for (const item of lo.items) {
        entry.rejectedItems += toNum(item.rejectedQuantity);
      }
      if (lo.dispatchDate && lo.actualReturnDate) {
        const d = Math.max(
          0,
          (lo.actualReturnDate.getTime() - lo.dispatchDate.getTime()) /
            86_400_000,
        );
        entry._daysSum += d;
        entry._completedCount += 1;
      }
      labMap.set(lo.labId, entry);
    }

    const byLaboratory = Array.from(labMap.values()).map((l) => ({
      labId: l.labId,
      labName: l.labName,
      ordersCount: l.ordersCount,
      rejectedItems: l.rejectedItems,
      avgTurnaroundDays:
        l._completedCount > 0
          ? Number((l._daysSum / l._completedCount).toFixed(2))
          : 0,
    }));

    return {
      summary: {
        totalOrders: orders.length,
        atLaboratoryCount: statusCounts.SENT_TO_LAB ?? 0,
        readyForCollectionCount: statusCounts.READY_FOR_DELIVERY ?? 0,
        deliveredCount: statusCounts.DELIVERED ?? 0,
        qcFailuresCount: qcFailures,
        remakesCount,
        warrantiesCount,
        avgOrderCompletionDays:
          deliveredWithDates > 0
            ? Number(
                (deliveredTurnaroundDaysSum / deliveredWithDates).toFixed(2),
              )
            : 0,
        outsourcedLabOrdersCount: labOrders.length,
      },
      statusCounts,
      byLaboratory,
    };
  }
}
