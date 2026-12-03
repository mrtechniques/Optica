import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MovementType, Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CreateStockAdjustmentDto } from './dto/inventory.dto';
import { InventoryMovementService } from './inventory-movement.service';
import { InventoryService } from './inventory.service';

@Injectable()
export class StockAdjustmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly movementService: InventoryMovementService,
    private readonly auditService: AuditService,
  ) {}

  async createAdjustment(
    context: FullTenantContext,
    dto: CreateStockAdjustmentDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const branch = await this.inventoryService.resolveWritableBranch(
      context,
      dto.branchId,
    );

    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: dto.variantId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: { product: { select: { id: true, name: true } } },
    });
    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    let rawQty: Prisma.Decimal;
    try {
      rawQty = new Prisma.Decimal(dto.quantity);
    } catch {
      throw new BadRequestException('quantity must be a valid decimal');
    }

    if (dto.adjustmentType === 'CORRECTION') {
      if (rawQty.isNegative()) {
        throw new BadRequestException(
          'CORRECTION target quantity cannot be negative',
        );
      }
    } else if (rawQty.lessThanOrEqualTo(0)) {
      throw new BadRequestException(
        'Adjustment quantity must be greater than zero',
      );
    }

    let unitCost: Prisma.Decimal | undefined;
    if (dto.unitCost !== undefined) {
      try {
        unitCost = new Prisma.Decimal(dto.unitCost);
        if (unitCost.isNegative()) {
          throw new BadRequestException('unitCost cannot be negative');
        }
      } catch (err) {
        if (err instanceof BadRequestException) throw err;
        throw new BadRequestException('unitCost must be a valid decimal');
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const existingInv = await tx.branchInventory.findUnique({
        where: {
          branchId_variantId: {
            branchId: branch.id,
            variantId: variant.id,
          },
        },
      });
      const currentQty = existingInv
        ? new Prisma.Decimal(existingInv.quantityOnHand)
        : new Prisma.Decimal(0);

      let delta: Prisma.Decimal;
      let movementType: MovementType;
      let allowExpiredBatchOutbound = false;

      switch (dto.adjustmentType) {
        case 'INCREASE':
          delta = rawQty;
          movementType = 'STOCK_ADJUSTMENT';
          break;
        case 'OPENING_STOCK':
          delta = rawQty;
          movementType = 'OPENING_STOCK';
          break;
        case 'DECREASE':
          delta = rawQty.negated();
          movementType = 'STOCK_ADJUSTMENT';
          break;
        case 'DAMAGE':
          delta = rawQty.negated();
          movementType = 'DAMAGE';
          break;
        case 'EXPIRY':
          delta = rawQty.negated();
          movementType = 'EXPIRY';
          allowExpiredBatchOutbound = true;
          break;
        case 'CORRECTION':
          delta = rawQty.minus(currentQty);
          movementType = 'STOCK_ADJUSTMENT';
          if (delta.isZero()) {
            throw new BadRequestException(
              'Adjusted quantity equals current stock on hand',
            );
          }
          break;
      }

      const mutation = await this.movementService.applyStockMutation(tx, {
        organizationId: context.organizationId,
        branchId: branch.id,
        variantId: variant.id,
        batchId: dto.batchId ?? null,
        movementType,
        quantityDelta: delta,
        unitCost: unitCost ?? variant.purchaseCost,
        referenceType: 'StockAdjustment',
        reason: dto.reason.trim(),
        notes: dto.notes?.trim() || null,
        performedById: context.userId,
        allowExpiredBatchOutbound,
      });

      const adjustment = await tx.stockAdjustment.create({
        data: {
          organizationId: context.organizationId,
          branchId: branch.id,
          variantId: variant.id,
          batchId: dto.batchId ?? null,
          adjustmentType: dto.adjustmentType,
          previousQuantity: mutation.movement.quantityBefore,
          adjustedQuantity: mutation.movement.quantityAfter,
          difference: delta,
          unitCost: mutation.movement.unitCost,
          reason: dto.reason.trim(),
          notes: dto.notes?.trim() || null,
          performedById: context.userId,
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          variant: {
            select: {
              id: true,
              sku: true,
              variantName: true,
              product: { select: { id: true, name: true } },
            },
          },
        },
      });

      return {
        adjustment,
        inventory: mutation.inventory,
        movement: mutation.movement,
      };
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: branch.id,
      actorUserId: context.userId,
      action: 'INVENTORY_STOCK_ADJUSTED',
      entityType: 'StockAdjustment',
      entityId: result.adjustment.id,
      metadata: {
        variantId: variant.id,
        adjustmentType: dto.adjustmentType,
        difference: result.adjustment.difference.toString(),
        reason: dto.reason.trim(),
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return result;
  }

  async listAdjustments(context: FullTenantContext, branchId?: string) {
    const scopedBranches = this.inventoryService.resolveAuthorizedBranchScope(
      context,
      branchId,
    );

    return this.prisma.stockAdjustment.findMany({
      where: {
        organizationId: context.organizationId,
        ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      },
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        variant: {
          select: {
            id: true,
            sku: true,
            variantName: true,
            product: { select: { id: true, name: true } },
          },
        },
        performedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });
  }
}
