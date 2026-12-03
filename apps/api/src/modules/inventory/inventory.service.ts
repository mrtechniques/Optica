import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  ListInventoryQueryDto,
  ListMovementsQueryDto,
  OpeningStockDto,
} from './dto/inventory.dto';
import {
  computeBatchStatus,
  InventoryMovementService,
} from './inventory-movement.service';

@Injectable()
export class InventoryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly movementService: InventoryMovementService,
    private readonly auditService: AuditService,
  ) {}

  resolveAuthorizedBranchScope(
    context: FullTenantContext,
    requestedBranchId?: string,
  ): string[] | null {
    if (requestedBranchId) {
      if (
        !context.isOwner &&
        !context.isSuperAdmin &&
        !context.authorizedBranchIds.includes(requestedBranchId)
      ) {
        throw new ForbiddenException(
          'Access to inventory for this branch is denied',
        );
      }
      return [requestedBranchId];
    }

    if (context.isOwner || context.isSuperAdmin) {
      return null; // organization-wide consolidated access
    }

    return context.authorizedBranchIds;
  }

  async resolveWritableBranch(
    context: FullTenantContext,
    requestedBranchId?: string,
  ) {
    const branchId = requestedBranchId ?? context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException(
        'Target branchId or X-Branch-Id header is required',
      );
    }

    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException('Access to target branch is denied');
    }

    const branch = await this.prisma.branch.findFirst({
      where: {
        id: branchId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found in organization');
    }
    if (!branch.isActive) {
      throw new BadRequestException('Branch is inactive');
    }
    return branch;
  }

  private parseDecimal(
    raw: string | undefined,
    field: string,
    opts?: { allowZero?: boolean },
  ): Prisma.Decimal {
    if (raw === undefined) {
      throw new BadRequestException(`${field} is required`);
    }
    try {
      const dec = new Prisma.Decimal(raw);
      if (opts?.allowZero ? dec.isNegative() : dec.lessThanOrEqualTo(0)) {
        throw new BadRequestException(
          `${field} must be ${opts?.allowZero ? 'non-negative' : 'greater than zero'}`,
        );
      }
      return dec;
    } catch (err) {
      if (err instanceof BadRequestException) throw err;
      throw new BadRequestException(`${field} must be a valid number`);
    }
  }

  async listInventory(
    context: FullTenantContext,
    query: ListInventoryQueryDto,
  ) {
    const scopedBranches = this.resolveAuthorizedBranchScope(
      context,
      query.branchId,
    );

    const where: Prisma.BranchInventoryWhereInput = {
      organizationId: context.organizationId,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.outOfStockOnly
        ? { availableQuantity: { lte: new Prisma.Decimal(0) } }
        : {}),
      ...(query.productType || query.q?.trim()
        ? {
            variant: {
              ...(query.productType
                ? { product: { productType: query.productType } }
                : {}),
              ...(query.q?.trim()
                ? {
                    OR: [
                      {
                        sku: {
                          contains: query.q.trim(),
                          mode: 'insensitive',
                        },
                      },
                      {
                        barcode: {
                          contains: query.q.trim(),
                          mode: 'insensitive',
                        },
                      },
                      {
                        variantName: {
                          contains: query.q.trim(),
                          mode: 'insensitive',
                        },
                      },
                      {
                        product: {
                          OR: [
                            {
                              name: {
                                contains: query.q.trim(),
                                mode: 'insensitive',
                              },
                            },
                            {
                              productCode: {
                                contains: query.q.trim(),
                                mode: 'insensitive',
                              },
                            },
                          ],
                        },
                      },
                    ],
                  }
                : {}),
            },
          }
        : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const allMatched = await this.prisma.branchInventory.findMany({
      where,
      orderBy: [{ updatedAt: 'desc' }],
      include: {
        branch: {
          select: { id: true, code: true, name: true, isActive: true },
        },
        variant: {
          include: {
            product: {
              select: {
                id: true,
                productCode: true,
                name: true,
                productType: true,
                inventoryUnit: true,
                requiresBatchTracking: true,
                requiresExpiryTracking: true,
                isActive: true,
                brand: { select: { id: true, name: true } },
                category: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    const enriched = allMatched.map((item) => {
      const stockStatus = item.availableQuantity.lessThanOrEqualTo(0)
        ? 'OUT_OF_STOCK'
        : item.reorderLevel.greaterThan(0) &&
            item.availableQuantity.lessThanOrEqualTo(item.reorderLevel)
          ? 'LOW_STOCK'
          : item.maximumStock &&
              item.quantityOnHand.greaterThan(item.maximumStock)
            ? 'EXCESS_STOCK'
            : 'IN_STOCK';

      return {
        ...item,
        stockStatus,
      };
    });

    const filtered = query.lowStockOnly
      ? enriched.filter(
          (i) =>
            i.stockStatus === 'LOW_STOCK' || i.stockStatus === 'OUT_OF_STOCK',
        )
      : enriched;

    const total = filtered.length;
    const items = filtered.slice((page - 1) * limit, page * limit);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getSummary(context: FullTenantContext, branchId?: string) {
    const scopedBranches = this.resolveAuthorizedBranchScope(context, branchId);

    const records = await this.prisma.branchInventory.findMany({
      where: {
        organizationId: context.organizationId,
        ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      },
      select: {
        quantityOnHand: true,
        availableQuantity: true,
        reorderLevel: true,
        maximumStock: true,
        totalValuation: true,
      },
    });

    let totalUnits = new Prisma.Decimal(0);
    let totalValuation = new Prisma.Decimal(0);
    let lowStockCount = 0;
    let outOfStockCount = 0;
    let excessStockCount = 0;

    for (const r of records) {
      totalUnits = totalUnits.plus(r.quantityOnHand);
      totalValuation = totalValuation.plus(r.totalValuation);
      if (r.availableQuantity.lessThanOrEqualTo(0)) {
        outOfStockCount += 1;
      } else if (
        r.reorderLevel.greaterThan(0) &&
        r.availableQuantity.lessThanOrEqualTo(r.reorderLevel)
      ) {
        lowStockCount += 1;
      } else if (
        r.maximumStock &&
        r.quantityOnHand.greaterThan(r.maximumStock)
      ) {
        excessStockCount += 1;
      }
    }

    const now = new Date();
    const soonDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const expiringBatchesCount = await this.prisma.inventoryBatch.count({
      where: {
        organizationId: context.organizationId,
        ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
        quantityAvailable: { gt: new Prisma.Decimal(0) },
        expiryDate: { lte: soonDate },
      },
    });

    return {
      totalSkus: records.length,
      totalUnits,
      totalValuation,
      lowStockCount,
      outOfStockCount,
      excessStockCount,
      expiringBatchesCount,
    };
  }

  async getVariantInventory(context: FullTenantContext, variantId: string) {
    const scopedBranches = this.resolveAuthorizedBranchScope(context);

    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: variantId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        product: {
          include: { brand: true, category: true },
        },
        branchPrices: {
          where: scopedBranches ? { branchId: { in: scopedBranches } } : {},
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
        inventories: {
          where: scopedBranches ? { branchId: { in: scopedBranches } } : {},
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
        batches: {
          where: scopedBranches ? { branchId: { in: scopedBranches } } : {},
          orderBy: { expiryDate: 'asc' },
          include: { branch: { select: { id: true, code: true, name: true } } },
        },
      },
    });

    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    return variant;
  }

  async recordOpeningStock(
    context: FullTenantContext,
    dto: OpeningStockDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const branch = await this.resolveWritableBranch(context, dto.branchId);
    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: dto.variantId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            requiresBatchTracking: true,
            requiresExpiryTracking: true,
          },
        },
      },
    });
    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    const quantity = this.parseDecimal(dto.quantity, 'quantity');
    const unitCost =
      dto.unitCost !== undefined
        ? this.parseDecimal(dto.unitCost, 'unitCost', { allowZero: true })
        : variant.purchaseCost;

    const minStock =
      dto.minimumStock !== undefined
        ? this.parseDecimal(dto.minimumStock, 'minimumStock', {
            allowZero: true,
          })
        : undefined;
    const reorderLevel =
      dto.reorderLevel !== undefined
        ? this.parseDecimal(dto.reorderLevel, 'reorderLevel', {
            allowZero: true,
          })
        : undefined;
    const maxStock =
      dto.maximumStock !== undefined
        ? this.parseDecimal(dto.maximumStock, 'maximumStock', {
            allowZero: true,
          })
        : undefined;

    if (variant.product.requiresBatchTracking && !dto.batchNumber?.trim()) {
      throw new BadRequestException(
        'batchNumber is required for batch-tracked products',
      );
    }
    if (variant.product.requiresExpiryTracking && !dto.expiryDate) {
      throw new BadRequestException(
        'expiryDate is required for expiry-tracked products',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      let batchId: string | null = null;
      if (dto.batchNumber?.trim()) {
        const batchNum = dto.batchNumber.trim();
        const existingBatch = await tx.inventoryBatch.findUnique({
          where: {
            branchId_variantId_batchNumber: {
              branchId: branch.id,
              variantId: variant.id,
              batchNumber: batchNum,
            },
          },
        });
        if (existingBatch) {
          throw new ConflictException(
            `Batch "${batchNum}" already exists in this branch`,
          );
        }

        const expiryDate = dto.expiryDate ? new Date(dto.expiryDate) : null;
        const createdBatch = await tx.inventoryBatch.create({
          data: {
            organizationId: context.organizationId,
            branchId: branch.id,
            variantId: variant.id,
            batchNumber: batchNum,
            manufacturerBatchRef: dto.manufacturerBatchRef?.trim() || null,
            manufacturingDate: dto.manufacturingDate
              ? new Date(dto.manufacturingDate)
              : null,
            expiryDate,
            quantityReceived: quantity,
            quantityAvailable: new Prisma.Decimal(0),
            purchaseCost: unitCost,
            status: computeBatchStatus(quantity, expiryDate),
            createdById: context.userId,
          },
        });
        batchId = createdBatch.id;
      }

      return this.movementService.applyStockMutation(tx, {
        organizationId: context.organizationId,
        branchId: branch.id,
        variantId: variant.id,
        batchId,
        movementType: 'OPENING_STOCK',
        quantityDelta: quantity,
        unitCost,
        referenceType: 'OpeningStock',
        reason: 'Opening stock entry',
        notes: dto.notes?.trim() || null,
        performedById: context.userId,
        minimumStock: minStock,
        reorderLevel,
        maximumStock: maxStock,
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: branch.id,
      actorUserId: context.userId,
      action: 'INVENTORY_OPENING_STOCK_RECORDED',
      entityType: 'BranchInventory',
      entityId: result.inventory.id,
      metadata: {
        variantId: variant.id,
        sku: variant.sku,
        quantity: quantity.toString(),
        unitCost: unitCost.toString(),
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return result;
  }

  async listMovements(
    context: FullTenantContext,
    query: ListMovementsQueryDto,
  ) {
    const scopedBranches = this.resolveAuthorizedBranchScope(
      context,
      query.branchId,
    );

    const where: Prisma.InventoryMovementWhereInput = {
      organizationId: context.organizationId,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.variantId ? { variantId: query.variantId } : {}),
      ...(query.movementType ? { movementType: query.movementType } : {}),
      ...(query.dateFrom || query.dateTo
        ? {
            occurredAt: {
              ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
              ...(query.dateTo
                ? {
                    lte: new Date(`${query.dateTo.slice(0, 10)}T23:59:59.999Z`),
                  }
                : {}),
            },
          }
        : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;

    const [total, items] = await Promise.all([
      this.prisma.inventoryMovement.count({ where }),
      this.prisma.inventoryMovement.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        include: {
          branch: { select: { id: true, code: true, name: true } },
          variant: {
            select: {
              id: true,
              sku: true,
              variantName: true,
              product: { select: { id: true, name: true, productCode: true } },
            },
          },
          batch: {
            select: { id: true, batchNumber: true, expiryDate: true },
          },
          performedBy: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
        },
      }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getLowStockAlerts(context: FullTenantContext, branchId?: string) {
    return this.listInventory(context, {
      branchId,
      lowStockOnly: true,
      page: 1,
      limit: 100,
    });
  }

  async getValuationReport(context: FullTenantContext, branchId?: string) {
    const scopedBranches = this.resolveAuthorizedBranchScope(context, branchId);

    const rows = await this.prisma.branchInventory.findMany({
      where: {
        organizationId: context.organizationId,
        ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        variant: {
          select: {
            id: true,
            sku: true,
            variantName: true,
            product: {
              select: {
                id: true,
                name: true,
                productCode: true,
                productType: true,
              },
            },
          },
        },
      },
      orderBy: [{ totalValuation: 'desc' }],
    });

    let organizationTotalValuation = new Prisma.Decimal(0);
    let organizationTotalUnits = new Prisma.Decimal(0);
    const branchMap = new Map<
      string,
      {
        branch: { id: string; code: string; name: string };
        skuCount: number;
        totalUnits: Prisma.Decimal;
        totalValuation: Prisma.Decimal;
      }
    >();

    for (const row of rows) {
      organizationTotalValuation = organizationTotalValuation.plus(
        row.totalValuation,
      );
      organizationTotalUnits = organizationTotalUnits.plus(row.quantityOnHand);
      const existing = branchMap.get(row.branchId);
      if (existing) {
        existing.skuCount += 1;
        existing.totalUnits = existing.totalUnits.plus(row.quantityOnHand);
        existing.totalValuation = existing.totalValuation.plus(
          row.totalValuation,
        );
      } else {
        branchMap.set(row.branchId, {
          branch: row.branch,
          skuCount: 1,
          totalUnits: new Prisma.Decimal(row.quantityOnHand),
          totalValuation: new Prisma.Decimal(row.totalValuation),
        });
      }
    }

    return {
      valuationMethod: 'WEIGHTED_AVERAGE_COST',
      organizationTotalUnits,
      organizationTotalValuation,
      branches: Array.from(branchMap.values()),
      items: rows,
    };
  }
}
