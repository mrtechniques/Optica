import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class ProcurementAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getProcurementAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [pos, grns, invoices, returns] = await Promise.all([
      this.prisma.purchaseOrder.groupBy({
        by: ['status'],
        where: {
          organizationId,
          ...branchFilter,
          orderDate: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
        _sum: { grandTotal: true },
      }),
      this.prisma.goodsReceivedNote.groupBy({
        by: ['status'],
        where: {
          organizationId,
          ...branchFilter,
          receivedDate: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
      }),
      this.prisma.supplierInvoice.findMany({
        where: {
          organizationId,
          ...branchFilter,
          invoiceDate: { gte: range.from, lte: range.to },
        },
        select: {
          id: true,
          supplierId: true,
          grandTotal: true,
          taxAmount: true,
          status: true,
          supplier: { select: { supplierName: true, supplierCode: true } },
        },
      }),
      this.prisma.purchaseReturn.aggregate({
        where: {
          organizationId,
          ...branchFilter,
          createdAt: { gte: range.from, lte: range.to },
        },
        _count: { _all: true },
        _sum: { totalAmount: true },
      }),
    ]);

    let totalBilled = 0;
    let totalTax = 0;
    const bySupplierMap = new Map<
      string,
      {
        supplierId: string;
        supplierName: string;
        invoiceCount: number;
        totalAmount: number;
      }
    >();

    for (const inv of invoices) {
      const amt = toNum(inv.grandTotal);
      totalBilled = Number((totalBilled + amt).toFixed(2));
      totalTax = Number((totalTax + toNum(inv.taxAmount)).toFixed(2));

      const s = bySupplierMap.get(inv.supplierId) ?? {
        supplierId: inv.supplierId,
        supplierName: inv.supplier.supplierName,
        invoiceCount: 0,
        totalAmount: 0,
      };
      s.invoiceCount += 1;
      s.totalAmount = Number((s.totalAmount + amt).toFixed(2));
      bySupplierMap.set(inv.supplierId, s);
    }

    return {
      summary: {
        recognizedPurchaseInvoices: invoices.length,
        totalBilledAmount: totalBilled,
        totalInputTax: totalTax,
        purchaseReturnsCount: returns._count._all,
        purchaseReturnsAmount: toNum(returns._sum.totalAmount),
      },
      purchaseOrdersByStatus: pos.map((p) => ({
        status: p.status,
        count: p._count._all,
        totalAmount: toNum(p._sum.grandTotal),
      })),
      grnsByStatus: grns.map((g) => ({
        status: g.status,
        count: g._count._all,
      })),
      topSuppliers: Array.from(bySupplierMap.values())
        .sort((a, b) => b.totalAmount - a.totalAmount)
        .slice(0, 20),
    };
  }
}
