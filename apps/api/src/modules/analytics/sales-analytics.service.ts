import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  applySortSearchPaginate,
  ResolvedDateRange,
  toNum,
} from './analytics-helpers';
import type { AnalyticsQueryDto } from './dto/analytics.dto';

function formatPeriodBucket(
  date: Date,
  timezone: string,
  groupBy: 'day' | 'week' | 'month',
): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const ymd = fmt.format(date); // YYYY-MM-DD
  if (groupBy === 'month') {
    return ymd.slice(0, 7); // YYYY-MM
  }
  if (groupBy === 'week') {
    const [y, m, d] = ymd.split('-').map(Number);
    const utc = new Date(Date.UTC(y, m - 1, d));
    const daysSinceMon = (utc.getUTCDay() + 6) % 7;
    utc.setUTCDate(utc.getUTCDate() - daysSinceMon);
    return utc.toISOString().slice(0, 10);
  }
  return ymd;
}

@Injectable()
export class SalesAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSalesAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
    query?: AnalyticsQueryDto,
  ) {
    const statusList = query?.transactionStatus
      ? [query.transactionStatus]
      : ['CONFIRMED', 'COMPLETED'];

    const itemFilter: Prisma.SaleItemWhereInput | undefined =
      query?.productId || query?.categoryId
        ? {
            ...(query.productId ? { productId: query.productId } : {}),
            ...(query.categoryId
              ? { product: { categoryId: query.categoryId } }
              : {}),
          }
        : undefined;

    const baseWhere: Prisma.SaleWhereInput = {
      organizationId,
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      status: { in: statusList as never[] },
      createdAt: { gte: range.from, lte: range.to },
      ...(query?.employeeId
        ? query.employeeId === 'UNASSIGNED'
          ? { createdById: null }
          : { createdById: query.employeeId }
        : {}),
      ...(query?.customerId ? { customerId: query.customerId } : {}),
      ...(query?.paymentMethod
        ? {
            paymentAllocations: {
              some: {
                payment: {
                  status: 'RECORDED',
                  paymentMethod: query.paymentMethod as never,
                },
              },
            },
          }
        : {}),
      ...(itemFilter ? { items: { some: itemFilter } } : {}),
    };

    const prevWhere: Prisma.SaleWhereInput = {
      organizationId,
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      status: { in: statusList as never[] },
      createdAt: { gte: range.prevFrom, lte: range.prevTo },
      ...(query?.employeeId
        ? query.employeeId === 'UNASSIGNED'
          ? { createdById: null }
          : { createdById: query.employeeId }
        : {}),
      ...(query?.customerId ? { customerId: query.customerId } : {}),
    };

    const hasSaleLevelSubFilters = Boolean(
      query?.employeeId ||
      query?.customerId ||
      query?.productId ||
      query?.categoryId ||
      query?.transactionStatus,
    );

    const [sales, prevAgg, returnsAgg, payments, items] = await Promise.all([
      this.prisma.sale.findMany({
        where: baseWhere,
        select: {
          id: true,
          branchId: true,
          grandTotal: true,
          taxableAmount: true,
          taxAmount: true,
          discountAmount: true,
          paidAmount: true,
          balanceDue: true,
          paymentStatus: true,
          createdAt: true,
          branch: { select: { id: true, name: true, code: true } },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.sale.aggregate({
        where: prevWhere,
        _count: { _all: true },
        _sum: { grandTotal: true },
      }),
      this.prisma.salesReturn.aggregate({
        where: {
          organizationId,
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
          status: 'COMPLETED',
          createdAt: { gte: range.from, lte: range.to },
          ...(query?.employeeId || query?.customerId
            ? {
                sale: {
                  ...(query.employeeId
                    ? query.employeeId === 'UNASSIGNED'
                      ? { createdById: null }
                      : { createdById: query.employeeId }
                    : {}),
                  ...(query.customerId ? { customerId: query.customerId } : {}),
                },
              }
            : {}),
        },
        _count: { _all: true },
        _sum: { totalReturnAmount: true, refundedAmount: true },
      }),
      hasSaleLevelSubFilters
        ? this.prisma.paymentAllocation
            .findMany({
              where: {
                organizationId,
                sale: baseWhere,
                payment: {
                  status: 'RECORDED',
                  ...(query?.paymentMethod
                    ? { paymentMethod: query.paymentMethod as never }
                    : {}),
                },
              },
              select: {
                allocatedAmount: true,
                payment: { select: { paymentMethod: true } },
              },
            })
            .then((allocs) => {
              const map = new Map<
                string,
                { paymentMethod: string; count: number; amount: number }
              >();
              for (const a of allocs) {
                const m = a.payment.paymentMethod;
                const e = map.get(m) ?? {
                  paymentMethod: m,
                  count: 0,
                  amount: 0,
                };
                e.count += 1;
                e.amount = Number(
                  (e.amount + toNum(a.allocatedAmount)).toFixed(2),
                );
                map.set(m, e);
              }
              return Array.from(map.values());
            })
        : this.prisma.salePayment
            .groupBy({
              by: ['paymentMethod'],
              where: {
                organizationId,
                ...(branchIds ? { branchId: { in: branchIds } } : {}),
                status: 'RECORDED',
                paidAt: { gte: range.from, lte: range.to },
                ...(query?.paymentMethod
                  ? { paymentMethod: query.paymentMethod as never }
                  : {}),
              },
              _count: { _all: true },
              _sum: { amount: true },
            })
            .then((rows) =>
              rows.map((p) => ({
                paymentMethod: p.paymentMethod,
                count: p._count._all,
                amount: toNum(p._sum.amount),
              })),
            ),
      this.prisma.saleItem.findMany({
        where: {
          organizationId,
          sale: baseWhere,
          ...(itemFilter ?? {}),
        },
        select: {
          productId: true,
          productNameSnapshot: true,
          skuSnapshot: true,
          quantity: true,
          lineTotal: true,
          taxableAmount: true,
          product: {
            select: {
              productType: true,
              brand: { select: { name: true } },
              category: { select: { id: true, name: true } },
            },
          },
        },
      }),
    ]);

    let grossSales = 0;
    let netTaxableSales = 0;
    let totalTax = 0;
    let totalDiscount = 0;
    let totalPaid = 0;
    let totalBalanceDue = 0;
    let paidCount = 0;
    let partialCount = 0;
    let unpaidCount = 0;

    const dailyMap = new Map<
      string,
      { date: string; salesCount: number; amount: number }
    >();
    const branchMap = new Map<
      string,
      {
        branchId: string;
        branchName: string;
        salesCount: number;
        totalAmount: number;
      }
    >();

    for (const s of sales) {
      const gt = toNum(s.grandTotal);
      grossSales = Number((grossSales + gt).toFixed(2));
      netTaxableSales = Number(
        (netTaxableSales + toNum(s.taxableAmount)).toFixed(2),
      );
      totalTax = Number((totalTax + toNum(s.taxAmount)).toFixed(2));
      totalDiscount = Number(
        (totalDiscount + toNum(s.discountAmount)).toFixed(2),
      );
      totalPaid = Number((totalPaid + toNum(s.paidAmount)).toFixed(2));
      totalBalanceDue = Number(
        (totalBalanceDue + toNum(s.balanceDue)).toFixed(2),
      );

      if (s.paymentStatus === 'PAID') paidCount += 1;
      else if (s.paymentStatus === 'PARTIAL') partialCount += 1;
      else unpaidCount += 1;

      const day = formatPeriodBucket(
        s.createdAt,
        range.timezone,
        query?.groupBy ?? 'day',
      );
      const dayEntry = dailyMap.get(day) ?? {
        date: day,
        salesCount: 0,
        amount: 0,
      };
      dayEntry.salesCount += 1;
      dayEntry.amount = Number((dayEntry.amount + gt).toFixed(2));
      dailyMap.set(day, dayEntry);

      const brEntry = branchMap.get(s.branchId) ?? {
        branchId: s.branchId,
        branchName: s.branch.name,
        salesCount: 0,
        totalAmount: 0,
      };
      brEntry.salesCount += 1;
      brEntry.totalAmount = Number((brEntry.totalAmount + gt).toFixed(2));
      branchMap.set(s.branchId, brEntry);
    }

    const byProductTypeMap = new Map<
      string,
      { productType: string; quantity: number; revenue: number }
    >();
    const byCategoryMap = new Map<
      string,
      { category: string; quantity: number; revenue: number }
    >();
    const topProductMap = new Map<
      string,
      {
        productId: string;
        name: string;
        sku: string | null;
        quantity: number;
        revenue: number;
      }
    >();

    for (const item of items) {
      const qty = toNum(item.quantity);
      const rev = toNum(item.lineTotal);
      const pType = item.product.productType;
      const ptEntry = byProductTypeMap.get(pType) ?? {
        productType: pType,
        quantity: 0,
        revenue: 0,
      };
      ptEntry.quantity = Number((ptEntry.quantity + qty).toFixed(2));
      ptEntry.revenue = Number((ptEntry.revenue + rev).toFixed(2));
      byProductTypeMap.set(pType, ptEntry);

      const catName = item.product.category?.name ?? 'Uncategorized';
      const cEntry = byCategoryMap.get(catName) ?? {
        category: catName,
        quantity: 0,
        revenue: 0,
      };
      cEntry.quantity = Number((cEntry.quantity + qty).toFixed(2));
      cEntry.revenue = Number((cEntry.revenue + rev).toFixed(2));
      byCategoryMap.set(catName, cEntry);

      const pEntry = topProductMap.get(item.productId) ?? {
        productId: item.productId,
        name: item.productNameSnapshot,
        sku: item.skuSnapshot,
        quantity: 0,
        revenue: 0,
      };
      pEntry.quantity = Number((pEntry.quantity + qty).toFixed(2));
      pEntry.revenue = Number((pEntry.revenue + rev).toFixed(2));
      topProductMap.set(item.productId, pEntry);
    }

    const salesCount = sales.length;
    const prevGrossSales = toNum(prevAgg._sum.grandTotal);
    const totalReturns = toNum(returnsAgg._sum.totalReturnAmount);

    const allProducts = Array.from(topProductMap.values());
    const productsPaginated = applySortSearchPaginate(allProducts, {
      search: query?.search,
      searchFields: ['name', 'sku'],
      sortBy: query?.sortBy,
      sortOrder: query?.sortOrder,
      page: query?.page,
      limit: query?.limit,
      defaultSortBy: 'revenue',
      defaultSortOrder: 'desc',
    });

    const totalCollectedPayments = Number(
      payments.reduce((acc, p) => acc + p.amount, 0).toFixed(2),
    );

    return {
      period: {
        preset: range.preset,
        fromDate: range.fromIso,
        toDate: range.toIso,
        timezone: range.timezone,
        groupBy: query?.groupBy ?? 'day',
      },
      summary: {
        salesCount,
        grossSales,
        netSalesAfterReturns: Number((grossSales - totalReturns).toFixed(2)),
        netTaxableSales,
        totalTax,
        totalDiscount,
        totalPaid,
        totalCollectedPayments,
        totalBalanceDue,
        averageOrderValue:
          salesCount > 0 ? Number((grossSales / salesCount).toFixed(2)) : 0,
        paidInvoicesCount: paidCount,
        partiallyPaidCount: partialCount,
        unpaidCount,
        returnsCount: returnsAgg._count._all,
        totalReturns,
        previousPeriodGrossSales: prevGrossSales,
        previousPeriodCount: prevAgg._count._all,
      },
      dailyTrend: Array.from(dailyMap.values()),
      byBranch: Array.from(branchMap.values()),
      byPaymentMethod: payments,
      byProductType: Array.from(byProductTypeMap.values()),
      byCategory: Array.from(byCategoryMap.values()),
      topProducts: allProducts
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 20),
      productsPaginated,
    };
  }
}
