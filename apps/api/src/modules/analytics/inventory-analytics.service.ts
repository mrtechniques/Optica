import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  applySortSearchPaginate,
  ResolvedDateRange,
  toNum,
} from './analytics-helpers';
import type { AnalyticsQueryDto } from './dto/analytics.dto';

@Injectable()
export class InventoryAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getInventoryAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
    query?: AnalyticsQueryDto,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [stockRows, movements, expiringBatches, soldVelocity] =
      await Promise.all([
        this.prisma.branchInventory.findMany({
          where: {
            organizationId,
            ...branchFilter,
            isActive: true,
            ...(query?.productId || query?.categoryId
              ? {
                  variant: {
                    product: {
                      ...(query.productId ? { id: query.productId } : {}),
                      ...(query.categoryId
                        ? { categoryId: query.categoryId }
                        : {}),
                    },
                  },
                }
              : {}),
          },
          include: {
            branch: { select: { id: true, name: true, code: true } },
            variant: {
              select: {
                id: true,
                sku: true,
                product: {
                  select: {
                    id: true,
                    name: true,
                    productType: true,
                    brand: { select: { name: true } },
                    category: { select: { name: true } },
                  },
                },
              },
            },
          },
        }),
        this.prisma.inventoryMovement.groupBy({
          by: ['movementType'],
          where: {
            organizationId,
            ...branchFilter,
            createdAt: { gte: range.from, lte: range.to },
          },
          _count: { _all: true },
          _sum: { quantityChange: true, totalCost: true },
        }),
        this.prisma.inventoryBatch.findMany({
          where: {
            organizationId,
            ...branchFilter,
            expiryDate: { not: null },
            quantityAvailable: { gt: 0 },
          },
          select: {
            id: true,
            batchNumber: true,
            expiryDate: true,
            quantityAvailable: true,
            variant: {
              select: { sku: true, product: { select: { name: true } } },
            },
          },
          take: 100,
        }),
        this.prisma.saleItem.groupBy({
          by: ['productId'],
          where: {
            organizationId,
            sale: {
              organizationId,
              ...branchFilter,
              status: { in: ['CONFIRMED', 'COMPLETED'] },
              createdAt: { gte: range.from, lte: range.to },
            },
          },
          _sum: { quantity: true, lineTotal: true },
        }),
      ]);

    const nowMs = Date.now();
    const thirtyDaysMs = 30 * 86_400_000;
    let totalUnits = 0;
    let totalValuation = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;

    const ageingBuckets = {
      d0_30: 0,
      d31_60: 0,
      d61_90: 0,
      d91_180: 0,
      d181_365: 0,
      d365Plus: 0,
    };

    const branchValMap = new Map<
      string,
      { branchId: string; branchName: string; units: number; valuation: number }
    >();
    const typeValMap = new Map<
      string,
      { productType: string; units: number; valuation: number }
    >();
    const lowStockItems: Array<{
      sku: string;
      productName: string;
      branchName: string;
      availableQuantity: number;
      reorderLevel: number;
    }> = [];

    for (const row of stockRows) {
      const qty = toNum(row.quantityOnHand);
      const avail = toNum(row.availableQuantity);
      const reorder = toNum(row.reorderLevel);
      const val = toNum(row.totalValuation);

      totalUnits = Number((totalUnits + qty).toFixed(2));
      totalValuation = Number((totalValuation + val).toFixed(2));

      if (avail <= 0) {
        outOfStockCount += 1;
      } else if (reorder > 0 && avail <= reorder) {
        lowStockCount += 1;
        lowStockItems.push({
          sku: row.variant.sku,
          productName: row.variant.product.name,
          branchName: row.branch.name,
          availableQuantity: avail,
          reorderLevel: reorder,
        });
      }

      const refDate = row.lastMovementAt ?? row.createdAt;
      const ageDays = Math.max(
        0,
        Math.floor((nowMs - refDate.getTime()) / 86_400_000),
      );
      if (ageDays <= 30)
        ageingBuckets.d0_30 = Number((ageingBuckets.d0_30 + val).toFixed(2));
      else if (ageDays <= 60)
        ageingBuckets.d31_60 = Number((ageingBuckets.d31_60 + val).toFixed(2));
      else if (ageDays <= 90)
        ageingBuckets.d61_90 = Number((ageingBuckets.d61_90 + val).toFixed(2));
      else if (ageDays <= 180)
        ageingBuckets.d91_180 = Number(
          (ageingBuckets.d91_180 + val).toFixed(2),
        );
      else if (ageDays <= 365)
        ageingBuckets.d181_365 = Number(
          (ageingBuckets.d181_365 + val).toFixed(2),
        );
      else
        ageingBuckets.d365Plus = Number(
          (ageingBuckets.d365Plus + val).toFixed(2),
        );

      const br = branchValMap.get(row.branchId) ?? {
        branchId: row.branchId,
        branchName: row.branch.name,
        units: 0,
        valuation: 0,
      };
      br.units = Number((br.units + qty).toFixed(2));
      br.valuation = Number((br.valuation + val).toFixed(2));
      branchValMap.set(row.branchId, br);

      const pType = row.variant.product.productType;
      const pt = typeValMap.get(pType) ?? {
        productType: pType,
        units: 0,
        valuation: 0,
      };
      pt.units = Number((pt.units + qty).toFixed(2));
      pt.valuation = Number((pt.valuation + val).toFixed(2));
      typeValMap.set(pType, pt);
    }

    let expiringCount = 0;
    let expiredCount = 0;
    for (const b of expiringBatches) {
      if (!b.expiryDate) continue;
      const diff = b.expiryDate.getTime() - nowMs;
      if (diff <= 0) expiredCount += 1;
      else if (diff <= thirtyDaysMs) expiringCount += 1;
    }

    const velocityMap = new Map<
      string,
      { soldQty: number; soldRevenue: number }
    >();
    for (const v of soldVelocity) {
      velocityMap.set(v.productId, {
        soldQty: toNum(v._sum.quantity),
        soldRevenue: toNum(v._sum.lineTotal),
      });
    }

    const stockItemRows: Array<Record<string, unknown>> = stockRows.map(
      (row) => {
        const vel = velocityMap.get(row.variant.product.id);
        return {
          sku: row.variant.sku,
          productId: row.variant.product.id,
          productName: row.variant.product.name,
          productType: row.variant.product.productType,
          categoryName: row.variant.product.category?.name ?? 'Uncategorized',
          branchName: row.branch.name,
          quantityOnHand: toNum(row.quantityOnHand),
          availableQuantity: toNum(row.availableQuantity),
          reorderLevel: toNum(row.reorderLevel),
          valuation: toNum(row.totalValuation),
          soldQtyInPeriod: vel?.soldQty ?? 0,
          soldRevenueInPeriod: vel?.soldRevenue ?? 0,
        };
      },
    );

    const fastMovingItems = [...stockItemRows]
      .filter((r) => Number(r.soldQtyInPeriod) > 0)
      .sort((a, b) => Number(b.soldQtyInPeriod) - Number(a.soldQtyInPeriod))
      .slice(0, 15);
    const slowMovingItems = [...stockItemRows]
      .filter(
        (r) =>
          Number(r.availableQuantity) > 0 && Number(r.soldQtyInPeriod) === 0,
      )
      .sort((a, b) => Number(b.valuation) - Number(a.valuation))
      .slice(0, 15);

    const stockItemsPaginated = applySortSearchPaginate(stockItemRows, {
      search: query?.search,
      searchFields: ['sku', 'productName', 'branchName', 'categoryName'],
      sortBy: query?.sortBy,
      sortOrder: query?.sortOrder,
      page: query?.page,
      limit: query?.limit,
      defaultSortBy: 'valuation',
      defaultSortOrder: 'desc',
    });

    const movementSummary = movements.map((m) => ({
      movementType: m.movementType,
      count: m._count._all,
      quantityChange: toNum(m._sum.quantityChange),
      totalCost: toNum(m._sum.totalCost),
    }));
    const netMovementQuantity = Number(
      movementSummary.reduce((acc, m) => acc + m.quantityChange, 0).toFixed(2),
    );

    return {
      summary: {
        skuLocationsCount: stockRows.length,
        totalUnits,
        totalValuation,
        lowStockCount,
        outOfStockCount,
        expiringCount,
        expiredCount,
        netMovementQuantity,
        valuationMethod: 'WEIGHTED_AVERAGE_COST',
        ageingBasis: 'LAST_MOVEMENT_OR_CREATED_AT',
      },
      ageingBuckets,
      byBranch: Array.from(branchValMap.values()),
      byProductType: Array.from(typeValMap.values()),
      movementSummary,
      lowStockItems: lowStockItems.slice(0, 25),
      fastMovingItems,
      slowMovingItems,
      stockItemsPaginated,
    };
  }
}
