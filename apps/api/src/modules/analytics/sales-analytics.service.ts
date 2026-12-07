import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class SalesAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getSalesAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const baseWhere: Prisma.SaleWhereInput = {
      organizationId,
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      status: { in: ['CONFIRMED', 'COMPLETED'] },
      createdAt: { gte: range.from, lte: range.to },
    };

    const prevWhere: Prisma.SaleWhereInput = {
      organizationId,
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      status: { in: ['CONFIRMED', 'COMPLETED'] },
      createdAt: { gte: range.prevFrom, lte: range.prevTo },
    };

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
        },
        _count: { _all: true },
        _sum: { totalReturnAmount: true, refundedAmount: true },
      }),
      this.prisma.salePayment.groupBy({
        by: ['paymentMethod'],
        where: {
          organizationId,
          ...(branchIds ? { branchId: { in: branchIds } } : {}),
          status: 'RECORDED',
          paidAt: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
        _sum: { amount: true },
      }),
      this.prisma.saleItem.findMany({
        where: {
          organizationId,
          sale: baseWhere,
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
              category: { select: { name: true } },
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

      const day = s.createdAt.toISOString().slice(0, 10);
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

    return {
      summary: {
        salesCount,
        grossSales,
        netSalesAfterReturns: Number((grossSales - totalReturns).toFixed(2)),
        netTaxableSales,
        totalTax,
        totalDiscount,
        totalPaid,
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
      byPaymentMethod: payments.map((p) => ({
        paymentMethod: p.paymentMethod,
        count: p._count._all,
        amount: toNum(p._sum.amount),
      })),
      byProductType: Array.from(byProductTypeMap.values()),
      byCategory: Array.from(byCategoryMap.values()),
      topProducts: Array.from(topProductMap.values())
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 20),
    };
  }
}
