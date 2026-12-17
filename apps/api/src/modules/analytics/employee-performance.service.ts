import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  applySortSearchPaginate,
  ResolvedDateRange,
  toNum,
} from './analytics-helpers';
import type { AnalyticsQueryDto } from './dto/analytics.dto';

export interface EmployeePerformanceRow extends Record<string, unknown> {
  employeeId: string;
  employeeName: string;
  email: string | null;
  salesCount: number;
  grossSales: number;
  discountTotal: number;
  taxTotal: number;
  returnsCount: number;
  returnsAmount: number;
  netSales: number;
  collectionsTotal: number;
  cashCollected: number;
  upiCollected: number;
  cardCollected: number;
  bankTransferCollected: number;
  chequeCollected: number;
  otherCollected: number;
  creditBalanceDue: number;
  averageBillValue: number;
  contributionPct: number;
  appointmentsHandled: number;
}

@Injectable()
export class EmployeePerformanceService {
  constructor(private readonly prisma: PrismaService) {}

  async getEmployeePerformanceReport(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
    query: AnalyticsQueryDto,
    includePerformance: boolean,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};
    const statusList = query.transactionStatus
      ? [query.transactionStatus]
      : ['CONFIRMED', 'COMPLETED'];

    const saleWhere: Prisma.SaleWhereInput = {
      organizationId,
      ...branchFilter,
      status: { in: statusList as never[] },
      createdAt: { gte: range.from, lte: range.to },
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.employeeId
        ? query.employeeId === 'UNASSIGNED'
          ? { createdById: null }
          : { createdById: query.employeeId }
        : {}),
    };

    const [sales, returns, allocations, appointments] = await Promise.all([
      this.prisma.sale.findMany({
        where: saleWhere,
        select: {
          id: true,
          createdById: true,
          grandTotal: true,
          discountAmount: true,
          taxAmount: true,
          balanceDue: true,
        },
      }),
      this.prisma.salesReturn.findMany({
        where: {
          organizationId,
          ...branchFilter,
          status: 'COMPLETED',
          createdAt: { gte: range.from, lte: range.to },
          ...(query.employeeId
            ? query.employeeId === 'UNASSIGNED'
              ? { sale: { createdById: null } }
              : { sale: { createdById: query.employeeId } }
            : {}),
        },
        select: {
          totalReturnAmount: true,
          sale: { select: { createdById: true } },
        },
      }),
      this.prisma.paymentAllocation.findMany({
        where: {
          organizationId,
          sale: saleWhere,
          payment: {
            status: 'RECORDED',
            ...(query.paymentMethod
              ? { paymentMethod: query.paymentMethod as never }
              : {}),
          },
        },
        select: {
          allocatedAmount: true,
          sale: { select: { createdById: true } },
          payment: { select: { paymentMethod: true } },
        },
      }),
      this.prisma.appointment.groupBy({
        by: ['assignedOptometristId'],
        where: {
          organizationId,
          ...branchFilter,
          assignedOptometristId: { not: null },
          appointmentDate: { gte: range.from, lte: range.to },
          ...(query.employeeId && query.employeeId !== 'UNASSIGNED'
            ? { assignedOptometristId: query.employeeId }
            : {}),
        },
        _count: { _all: true },
      }),
    ]);

    const buckets = new Map<
      string,
      {
        salesCount: number;
        grossSales: number;
        discountTotal: number;
        taxTotal: number;
        returnsCount: number;
        returnsAmount: number;
        collectionsTotal: number;
        cashCollected: number;
        upiCollected: number;
        cardCollected: number;
        bankTransferCollected: number;
        chequeCollected: number;
        otherCollected: number;
        creditBalanceDue: number;
        appointmentsHandled: number;
      }
    >();

    const ensureBucket = (key: string) => {
      let b = buckets.get(key);
      if (!b) {
        b = {
          salesCount: 0,
          grossSales: 0,
          discountTotal: 0,
          taxTotal: 0,
          returnsCount: 0,
          returnsAmount: 0,
          collectionsTotal: 0,
          cashCollected: 0,
          upiCollected: 0,
          cardCollected: 0,
          bankTransferCollected: 0,
          chequeCollected: 0,
          otherCollected: 0,
          creditBalanceDue: 0,
          appointmentsHandled: 0,
        };
        buckets.set(key, b);
      }
      return b;
    };

    for (const s of sales) {
      const key = s.createdById ?? 'UNASSIGNED';
      const b = ensureBucket(key);
      b.salesCount += 1;
      b.grossSales = Number((b.grossSales + toNum(s.grandTotal)).toFixed(2));
      b.discountTotal = Number(
        (b.discountTotal + toNum(s.discountAmount)).toFixed(2),
      );
      b.taxTotal = Number((b.taxTotal + toNum(s.taxAmount)).toFixed(2));
      b.creditBalanceDue = Number(
        (b.creditBalanceDue + toNum(s.balanceDue)).toFixed(2),
      );
    }

    for (const r of returns) {
      const key = r.sale?.createdById ?? 'UNASSIGNED';
      const b = ensureBucket(key);
      b.returnsCount += 1;
      b.returnsAmount = Number(
        (b.returnsAmount + toNum(r.totalReturnAmount)).toFixed(2),
      );
    }

    for (const a of allocations) {
      const key = a.sale?.createdById ?? 'UNASSIGNED';
      const b = ensureBucket(key);
      const amt = toNum(a.allocatedAmount);
      b.collectionsTotal = Number((b.collectionsTotal + amt).toFixed(2));
      const method = a.payment.paymentMethod;
      if (method === 'CASH') {
        b.cashCollected = Number((b.cashCollected + amt).toFixed(2));
      } else if (method === 'UPI') {
        b.upiCollected = Number((b.upiCollected + amt).toFixed(2));
      } else if (method === 'CARD') {
        b.cardCollected = Number((b.cardCollected + amt).toFixed(2));
      } else if (method === 'BANK_TRANSFER') {
        b.bankTransferCollected = Number(
          (b.bankTransferCollected + amt).toFixed(2),
        );
      } else if (method === 'CHEQUE') {
        b.chequeCollected = Number((b.chequeCollected + amt).toFixed(2));
      } else {
        b.otherCollected = Number((b.otherCollected + amt).toFixed(2));
      }
    }

    for (const apt of appointments) {
      if (!apt.assignedOptometristId) continue;
      const b = ensureBucket(apt.assignedOptometristId);
      b.appointmentsHandled += apt._count._all;
    }

    const userIds = Array.from(buckets.keys()).filter(
      (k) => k !== 'UNASSIGNED',
    );
    const users = userIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    let totalGrossSales = 0;
    let totalReturns = 0;
    let totalNetSales = 0;
    let totalCollections = 0;
    let totalCreditDue = 0;

    const rawRows: EmployeePerformanceRow[] = [];
    for (const [key, b] of buckets.entries()) {
      const netSales = Number((b.grossSales - b.returnsAmount).toFixed(2));
      totalGrossSales = Number((totalGrossSales + b.grossSales).toFixed(2));
      totalReturns = Number((totalReturns + b.returnsAmount).toFixed(2));
      totalNetSales = Number((totalNetSales + netSales).toFixed(2));
      totalCollections = Number(
        (totalCollections + b.collectionsTotal).toFixed(2),
      );
      totalCreditDue = Number((totalCreditDue + b.creditBalanceDue).toFixed(2));

      const u = key === 'UNASSIGNED' ? undefined : userMap.get(key);
      const name =
        key === 'UNASSIGNED'
          ? 'Unassigned'
          : u
            ? `${u.firstName} ${u.lastName ?? ''}`.trim()
            : 'Staff Member';

      rawRows.push({
        employeeId: key,
        employeeName: name,
        email: u?.email ?? null,
        salesCount: b.salesCount,
        grossSales: includePerformance ? b.grossSales : 0,
        discountTotal: includePerformance ? b.discountTotal : 0,
        taxTotal: includePerformance ? b.taxTotal : 0,
        returnsCount: b.returnsCount,
        returnsAmount: includePerformance ? b.returnsAmount : 0,
        netSales: includePerformance ? netSales : 0,
        collectionsTotal: includePerformance ? b.collectionsTotal : 0,
        cashCollected: includePerformance ? b.cashCollected : 0,
        upiCollected: includePerformance ? b.upiCollected : 0,
        cardCollected: includePerformance ? b.cardCollected : 0,
        bankTransferCollected: includePerformance ? b.bankTransferCollected : 0,
        chequeCollected: includePerformance ? b.chequeCollected : 0,
        otherCollected: includePerformance ? b.otherCollected : 0,
        creditBalanceDue: includePerformance ? b.creditBalanceDue : 0,
        averageBillValue:
          includePerformance && b.salesCount > 0
            ? Number((b.grossSales / b.salesCount).toFixed(2))
            : 0,
        contributionPct: 0,
        appointmentsHandled: b.appointmentsHandled,
      });
    }

    if (includePerformance && totalNetSales > 0) {
      for (const row of rawRows) {
        row.contributionPct = Number(
          ((row.netSales / totalNetSales) * 100).toFixed(2),
        );
      }
    }

    const paginated = applySortSearchPaginate(rawRows, {
      search: query.search,
      searchFields: ['employeeName', 'email'],
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
      page: query.page,
      limit: query.limit,
      defaultSortBy: includePerformance ? 'netSales' : 'salesCount',
      defaultSortOrder: 'desc',
    });

    return {
      period: {
        preset: range.preset,
        fromDate: range.fromIso,
        toDate: range.toIso,
        timezone: range.timezone,
      },
      includePerformanceMetrics: includePerformance,
      totals: {
        employeeCount: rawRows.length,
        totalSalesCount: sales.length,
        totalGrossSales: includePerformance ? totalGrossSales : null,
        totalReturns: includePerformance ? totalReturns : null,
        totalNetSales: includePerformance ? totalNetSales : null,
        totalCollections: includePerformance ? totalCollections : null,
        totalCreditDue: includePerformance ? totalCreditDue : null,
      },
      ...paginated,
    };
  }

  async getEmployeeTransactions(
    organizationId: string,
    branchIds: string[] | null,
    employeeId: string,
    range: ResolvedDateRange,
    query: AnalyticsQueryDto,
    includePerformance: boolean,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};
    const where: Prisma.SaleWhereInput = {
      organizationId,
      ...branchFilter,
      status: { in: ['CONFIRMED', 'COMPLETED'] },
      createdAt: { gte: range.from, lte: range.to },
      ...(employeeId === 'UNASSIGNED'
        ? { createdById: null }
        : { createdById: employeeId }),
    };

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));

    const [total, sales] = await Promise.all([
      this.prisma.sale.count({ where }),
      this.prisma.sale.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          saleNumber: true,
          status: true,
          paymentStatus: true,
          grandTotal: true,
          discountAmount: true,
          paidAmount: true,
          balanceDue: true,
          createdAt: true,
          branch: { select: { id: true, name: true, code: true } },
          customer: { select: { id: true, firstName: true, lastName: true } },
          paymentAllocations: {
            where: { payment: { status: 'RECORDED' } },
            select: {
              allocatedAmount: true,
              payment: { select: { paymentMethod: true, paidAt: true } },
            },
          },
        },
      }),
    ]);

    return {
      employeeId,
      period: {
        preset: range.preset,
        fromDate: range.fromIso,
        toDate: range.toIso,
      },
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
      items: sales.map((s) => ({
        id: s.id,
        saleNumber: s.saleNumber,
        status: s.status,
        paymentStatus: s.paymentStatus,
        branchName: s.branch.name,
        customerName: s.customer
          ? `${s.customer.firstName} ${s.customer.lastName ?? ''}`.trim()
          : 'Walk-in',
        createdAt: s.createdAt,
        ...(includePerformance
          ? {
              grandTotal: toNum(s.grandTotal),
              discountAmount: toNum(s.discountAmount),
              paidAmount: toNum(s.paidAmount),
              balanceDue: toNum(s.balanceDue),
              payments: s.paymentAllocations.map((pa) => ({
                method: pa.payment.paymentMethod,
                amount: toNum(pa.allocatedAmount),
                paidAt: pa.payment.paidAt,
              })),
            }
          : {}),
      })),
    };
  }
}
