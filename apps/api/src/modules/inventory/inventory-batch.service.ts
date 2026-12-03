import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CreateBatchDto, ListBatchesQueryDto } from './dto/inventory.dto';
import {
  computeBatchStatus,
  InventoryMovementService,
} from './inventory-movement.service';
import { InventoryService } from './inventory.service';

@Injectable()
export class InventoryBatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inventoryService: InventoryService,
    private readonly movementService: InventoryMovementService,
    private readonly auditService: AuditService,
  ) {}

  async listBatches(context: FullTenantContext, query: ListBatchesQueryDto) {
    const scopedBranches = this.inventoryService.resolveAuthorizedBranchScope(
      context,
      query.branchId,
    );

    const where: Prisma.InventoryBatchWhereInput = {
      organizationId: context.organizationId,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.variantId ? { variantId: query.variantId } : {}),
    };

    const rows = await this.prisma.inventoryBatch.findMany({
      where,
      orderBy: [{ expiryDate: 'asc' }, { createdAt: 'desc' }],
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
    });

    const withLiveStatus = rows.map((b) => {
      const computedStatus = computeBatchStatus(
        new Prisma.Decimal(b.quantityAvailable),
        b.expiryDate,
      );
      return {
        ...b,
        computedStatus,
        isSaleable:
          computedStatus !== 'EXPIRED' && computedStatus !== 'DEPLETED',
      };
    });

    const now = new Date();
    const filtered = withLiveStatus.filter((b) => {
      if (query.status && b.computedStatus !== query.status) {
        return false;
      }
      if (query.expiringWithinDays !== undefined) {
        if (!b.expiryDate) return false;
        const limitMs =
          now.getTime() + query.expiringWithinDays * 24 * 60 * 60 * 1000;
        if (b.expiryDate.getTime() > limitMs) return false;
      }
      return true;
    });

    const page = query.page ?? 1;
    const limit = query.limit ?? 25;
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

  async createBatch(context: FullTenantContext, dto: CreateBatchDto) {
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
    });
    if (!variant) {
      throw new NotFoundException('Product variant not found');
    }

    const batchNumber = dto.batchNumber.trim();
    const duplicate = await this.prisma.inventoryBatch.findUnique({
      where: {
        branchId_variantId_batchNumber: {
          branchId: branch.id,
          variantId: variant.id,
          batchNumber,
        },
      },
    });
    if (duplicate) {
      throw new ConflictException(
        `Batch "${batchNumber}" already exists in branch ${branch.name}`,
      );
    }

    const qty = new Prisma.Decimal(dto.quantityReceived);
    if (qty.lessThanOrEqualTo(0)) {
      throw new BadRequestException(
        'quantityReceived must be greater than zero',
      );
    }

    const cost =
      dto.purchaseCost !== undefined
        ? new Prisma.Decimal(dto.purchaseCost)
        : variant.purchaseCost;
    const expiryDate = dto.expiryDate ? new Date(dto.expiryDate) : null;
    const syncOpeningStock = dto.syncOpeningStock ?? true;

    const batch = await this.prisma.$transaction(async (tx) => {
      const created = await tx.inventoryBatch.create({
        data: {
          organizationId: context.organizationId,
          branchId: branch.id,
          variantId: variant.id,
          batchNumber,
          manufacturerBatchRef: dto.manufacturerBatchRef?.trim() || null,
          manufacturingDate: dto.manufacturingDate
            ? new Date(dto.manufacturingDate)
            : null,
          expiryDate,
          quantityReceived: qty,
          quantityAvailable: syncOpeningStock ? new Prisma.Decimal(0) : qty,
          purchaseCost: cost,
          status: computeBatchStatus(qty, expiryDate),
          createdById: context.userId,
        },
      });

      if (syncOpeningStock) {
        await this.movementService.applyStockMutation(tx, {
          organizationId: context.organizationId,
          branchId: branch.id,
          variantId: variant.id,
          batchId: created.id,
          movementType: 'OPENING_STOCK',
          quantityDelta: qty,
          unitCost: cost,
          referenceType: 'InventoryBatch',
          referenceId: created.id,
          referenceNumber: batchNumber,
          reason: `Batch ${batchNumber} received`,
          performedById: context.userId,
        });
      }

      return tx.inventoryBatch.findUniqueOrThrow({
        where: { id: created.id },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          variant: { select: { id: true, sku: true, variantName: true } },
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: branch.id,
      actorUserId: context.userId,
      action: 'INVENTORY_BATCH_CREATED',
      entityType: 'InventoryBatch',
      entityId: batch.id,
      metadata: {
        batchNumber,
        variantId: variant.id,
        quantityReceived: qty.toString(),
      },
    });

    return batch;
  }

  async listExpiringBatches(
    context: FullTenantContext,
    query: ListBatchesQueryDto,
  ) {
    return this.listBatches(context, {
      ...query,
      expiringWithinDays: query.expiringWithinDays ?? 30,
    });
  }
}
