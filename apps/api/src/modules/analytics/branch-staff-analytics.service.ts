import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class BranchStaffAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getBranchComparison(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branches = await this.prisma.branch.findMany({
      where: {
        organizationId,
        deletedAt: null,
        ...(branchIds ? { id: { in: branchIds } } : {}),
      },
      select: { id: true, code: true, name: true, city: true, isActive: true },
      orderBy: { name: 'asc' },
    });

    const targetIds = branches.map((b) => b.id);
    if (targetIds.length === 0) {
      return {
        branches: [],
        consolidated: { totalSales: 0, totalInventoryValuation: 0 },
      };
    }

    const [salesByBranch, invByBranch, aptsByBranch, ordersByBranch] =
      await Promise.all([
        this.prisma.sale.groupBy({
          by: ['branchId'],
          where: {
            organizationId,
            branchId: { in: targetIds },
            status: { in: ['CONFIRMED', 'COMPLETED'] },
            createdAt: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
          _sum: { grandTotal: true, balanceDue: true },
        }),
        this.prisma.branchInventory.groupBy({
          by: ['branchId'],
          where: {
            organizationId,
            branchId: { in: targetIds },
            isActive: true,
          },
          _sum: { totalValuation: true, quantityOnHand: true },
        }),
        this.prisma.appointment.groupBy({
          by: ['branchId'],
          where: {
            organizationId,
            branchId: { in: targetIds },
            appointmentDate: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
        }),
        this.prisma.spectacleOrder.groupBy({
          by: ['branchId'],
          where: {
            organizationId,
            branchId: { in: targetIds },
            deletedAt: null,
            orderDate: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
        }),
      ]);

    const salesMap = new Map(salesByBranch.map((s) => [s.branchId, s]));
    const invMap = new Map(invByBranch.map((i) => [i.branchId, i]));
    const aptMap = new Map(
      aptsByBranch.map((a) => [a.branchId, a._count._all]),
    );
    const ordMap = new Map(
      ordersByBranch.map((o) => [o.branchId, o._count._all]),
    );

    let totalSales = 0;
    let totalInventoryValuation = 0;

    const rows = branches.map((b) => {
      const s = salesMap.get(b.id);
      const i = invMap.get(b.id);
      const salesAmt = toNum(s?._sum?.grandTotal);
      const invVal = toNum(i?._sum?.totalValuation);
      totalSales = Number((totalSales + salesAmt).toFixed(2));
      totalInventoryValuation = Number(
        (totalInventoryValuation + invVal).toFixed(2),
      );

      return {
        branchId: b.id,
        code: b.code,
        name: b.name,
        city: b.city,
        salesCount: s?._count?._all ?? 0,
        salesAmount: salesAmt,
        receivables: toNum(s?._sum?.balanceDue),
        inventoryUnits: toNum(i?._sum?.quantityOnHand),
        inventoryValuation: invVal,
        appointmentsCount: aptMap.get(b.id) ?? 0,
        spectacleOrdersCount: ordMap.get(b.id) ?? 0,
      };
    });

    return {
      consolidationNote:
        'Inter-branch stock transfers are excluded from consolidated sales totals.',
      consolidated: {
        branchCount: rows.length,
        totalSales,
        totalInventoryValuation,
      },
      branches: rows,
    };
  }

  async getStaffAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
    includePerformance: boolean,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [salesByStaff, appointmentsByOptom] = await Promise.all([
      this.prisma.sale.groupBy({
        by: ['createdById'],
        where: {
          organizationId,
          ...branchFilter,
          createdById: { not: null },
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          createdAt: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
        _sum: { grandTotal: true, discountAmount: true },
      }),
      this.prisma.appointment.groupBy({
        by: ['assignedOptometristId'],
        where: {
          organizationId,
          ...branchFilter,
          assignedOptometristId: { not: null },
          appointmentDate: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
      }),
    ]);

    const userIds = Array.from(
      new Set([
        ...salesByStaff
          .map((s) => s.createdById)
          .filter((x): x is string => Boolean(x)),
        ...appointmentsByOptom
          .map((a) => a.assignedOptometristId)
          .filter((x): x is string => Boolean(x)),
      ]),
    );

    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : [];
    const userMap = new Map(
      users.map((u) => [u.id, `${u.firstName} ${u.lastName ?? ''}`.trim()]),
    );

    const salesMap = new Map(
      salesByStaff.filter((s) => s.createdById).map((s) => [s.createdById!, s]),
    );
    const aptMap = new Map(
      appointmentsByOptom
        .filter((a) => a.assignedOptometristId)
        .map((a) => [a.assignedOptometristId!, a._count?._all ?? 0]),
    );

    const staff = userIds.map((uid) => {
      const s = salesMap.get(uid);
      const salesCount = s?._count?._all ?? 0;
      const salesTotal = toNum(s?._sum?.grandTotal);
      return {
        userId: uid,
        staffName: userMap.get(uid) ?? 'Staff Member',
        salesTransactionsCount: salesCount,
        appointmentsHandled: aptMap.get(uid) ?? 0,
        ...(includePerformance
          ? {
              salesTotal,
              averageTransactionValue:
                salesCount > 0
                  ? Number((salesTotal / salesCount).toFixed(2))
                  : 0,
              discountsGranted: toNum(s?._sum?.discountAmount),
            }
          : {}),
      };
    });

    return {
      includePerformanceMetrics: includePerformance,
      staff,
    };
  }
}
