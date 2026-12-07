import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { ResolvedDateRange, toNum } from './analytics-helpers';

@Injectable()
export class InventoryAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async getInventoryAnalytics(
    organizationId: string,
    branchIds: string[] | null,
    range: ResolvedDateRange,
  ) {
    const branchFilter = branchIds ? { branchId: { in: branchIds } } : {};

    const [stockRows, movements, expiringBatches] = await Promise.all([
      this.prisma.branchInventory.findMany({
        where: {
          organizationId,
          ...branchFilter,
          isActive: true,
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

    return {
      summary: {
        skuLocationsCount: stockRows.length,
        totalUnits,
        totalValuation,
        lowStockCount,
        outOfStockCount,
        expiringCount,
        expiredCount,
        valuationMethod: 'WEIGHTED_AVERAGE_COST',
        ageingBasis: 'LAST_MOVEMENT_OR_CREATED_AT',
      },
      ageingBuckets,
      byBranch: Array.from(branchValMap.values()),
      byProductType: Array.from(typeValMap.values()),
      movementSummary: movements.map((m) => ({
        movementType: m.movementType,
        count: m._count._all,
        quantityChange: toNum(m._sum.quantityChange),
        totalCost: toNum(m._sum.totalCost),
      })),
      lowStockItems: lowStockItems.slice(0, 25),
    };
  }
}
