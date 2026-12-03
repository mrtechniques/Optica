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
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import {
  CancelTransferDto,
  CreateTransferDto,
  ListTransfersQueryDto,
  ReceiveTransferDto,
  UpdateTransferDto,
} from './dto/inventory.dto';
import {
  computeBatchStatus,
  InventoryMovementService,
} from './inventory-movement.service';
import { InventoryService } from './inventory.service';

@Injectable()
export class StockTransferService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: CatalogSequenceService,
    private readonly inventoryService: InventoryService,
    private readonly movementService: InventoryMovementService,
    private readonly auditService: AuditService,
  ) {}

  private assertBranchPermitted(
    context: FullTenantContext,
    branchId: string,
    role: string,
  ) {
    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException(`Access to ${role} branch is denied`);
    }
  }

  private async ensureTransferInOrg(
    organizationId: string,
    transferId: string,
  ) {
    const transfer = await this.prisma.stockTransfer.findFirst({
      where: { id: transferId, organizationId },
      include: {
        sourceBranch: {
          select: { id: true, code: true, name: true, isActive: true },
        },
        destinationBranch: {
          select: { id: true, code: true, name: true, isActive: true },
        },
        requestedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        approvedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        dispatchedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        receivedBy: {
          select: { id: true, firstName: true, lastName: true },
        },
        items: {
          include: {
            variant: {
              select: {
                id: true,
                sku: true,
                variantName: true,
                product: {
                  select: { id: true, name: true, productCode: true },
                },
              },
            },
            batch: {
              select: { id: true, batchNumber: true, expiryDate: true },
            },
          },
        },
      },
    });
    if (!transfer) {
      throw new NotFoundException('Stock transfer not found');
    }
    return transfer;
  }

  async listTransfers(
    context: FullTenantContext,
    query: ListTransfersQueryDto,
  ) {
    const scopedBranches = this.inventoryService.resolveAuthorizedBranchScope(
      context,
      query.branchId,
    );

    const where: Prisma.StockTransferWhereInput = {
      organizationId: context.organizationId,
      ...(query.status ? { status: query.status } : {}),
      ...(scopedBranches
        ? {
            OR: [
              { sourceBranchId: { in: scopedBranches } },
              { destinationBranchId: { in: scopedBranches } },
            ],
          }
        : {}),
    };

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [total, items] = await Promise.all([
      this.prisma.stockTransfer.count({ where }),
      this.prisma.stockTransfer.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          sourceBranch: { select: { id: true, code: true, name: true } },
          destinationBranch: { select: { id: true, code: true, name: true } },
          _count: { select: { items: true } },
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

  async getTransferDetails(context: FullTenantContext, transferId: string) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );

    if (!context.isOwner && !context.isSuperAdmin) {
      const authorized =
        context.authorizedBranchIds.includes(transfer.sourceBranchId) ||
        context.authorizedBranchIds.includes(transfer.destinationBranchId);
      if (!authorized) {
        throw new ForbiddenException('Access to this stock transfer is denied');
      }
    }

    return transfer;
  }

  async createTransfer(context: FullTenantContext, dto: CreateTransferDto) {
    const sourceBranchId = dto.sourceBranchId ?? context.activeBranchId;
    if (!sourceBranchId) {
      throw new BadRequestException(
        'sourceBranchId or X-Branch-Id is required',
      );
    }

    if (sourceBranchId === dto.destinationBranchId) {
      throw new BadRequestException(
        'Source and destination branches must be different',
      );
    }

    this.assertBranchPermitted(context, sourceBranchId, 'source');

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('At least one transfer item is required');
    }

    const [sourceBranch, destBranch] = await Promise.all([
      this.prisma.branch.findFirst({
        where: {
          id: sourceBranchId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
      this.prisma.branch.findFirst({
        where: {
          id: dto.destinationBranchId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
    ]);

    if (!sourceBranch || !destBranch) {
      throw new NotFoundException(
        'Source or destination branch not found in organization',
      );
    }
    if (!sourceBranch.isActive || !destBranch.isActive) {
      throw new BadRequestException(
        'Both source and destination branches must be active',
      );
    }

    const variantIds = dto.items.map((i) => i.variantId);
    if (new Set(variantIds).size !== variantIds.length) {
      throw new ConflictException(
        'Duplicate variants in transfer request items',
      );
    }

    const variants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: variantIds },
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (variants.length !== variantIds.length) {
      throw new NotFoundException(
        'One or more product variants not found in organization',
      );
    }

    const preparedItems = dto.items.map((item) => {
      const qty = new Prisma.Decimal(item.requestedQuantity);
      if (qty.lessThanOrEqualTo(0)) {
        throw new BadRequestException(
          'requestedQuantity must be greater than zero',
        );
      }
      return {
        variantId: item.variantId,
        batchId: item.batchId ?? null,
        requestedQuantity: qty,
        notes: item.notes?.trim() || null,
      };
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const transferNumber = await this.sequenceService.allocateNext(
        context.organizationId,
        'TRANSFER',
        'TRF',
        tx,
      );

      return tx.stockTransfer.create({
        data: {
          organizationId: context.organizationId,
          transferNumber,
          sourceBranchId,
          destinationBranchId: dto.destinationBranchId,
          status: 'DRAFT',
          notes: dto.notes?.trim() || null,
          requestedById: context.userId,
          items: { create: preparedItems },
        },
        include: {
          sourceBranch: { select: { id: true, code: true, name: true } },
          destinationBranch: { select: { id: true, code: true, name: true } },
          items: true,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: sourceBranchId,
      actorUserId: context.userId,
      action: 'STOCK_TRANSFER_CREATED',
      entityType: 'StockTransfer',
      entityId: created.id,
      metadata: {
        transferNumber: created.transferNumber,
        sourceBranchId,
        destinationBranchId: dto.destinationBranchId,
      },
    });

    return created;
  }

  async updateDraftTransfer(
    context: FullTenantContext,
    transferId: string,
    dto: UpdateTransferDto,
  ) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );
    this.assertBranchPermitted(context, transfer.sourceBranchId, 'source');

    if (transfer.status !== 'DRAFT') {
      throw new ConflictException('Only DRAFT transfers can be edited');
    }

    return this.prisma.$transaction(async (tx) => {
      if (dto.items) {
        if (dto.items.length === 0) {
          throw new BadRequestException(
            'Transfer must include at least one item',
          );
        }
        await tx.stockTransferItem.deleteMany({ where: { transferId } });
        await tx.stockTransferItem.createMany({
          data: dto.items.map((item) => {
            const qty = new Prisma.Decimal(item.requestedQuantity);
            if (qty.lessThanOrEqualTo(0)) {
              throw new BadRequestException(
                'requestedQuantity must be greater than zero',
              );
            }
            return {
              transferId,
              variantId: item.variantId,
              batchId: item.batchId ?? null,
              requestedQuantity: qty,
              notes: item.notes?.trim() || null,
            };
          }),
        });
      }

      return tx.stockTransfer.update({
        where: { id: transferId },
        data: {
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
        include: { items: true },
      });
    });
  }

  async submitTransfer(context: FullTenantContext, transferId: string) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );
    this.assertBranchPermitted(context, transfer.sourceBranchId, 'source');

    if (transfer.status !== 'DRAFT') {
      throw new ConflictException('Only DRAFT transfers can be submitted');
    }

    for (const item of transfer.items) {
      const inv = await this.prisma.branchInventory.findUnique({
        where: {
          branchId_variantId: {
            branchId: transfer.sourceBranchId,
            variantId: item.variantId,
          },
        },
      });
      const avail = inv
        ? new Prisma.Decimal(inv.availableQuantity)
        : new Prisma.Decimal(0);
      if (avail.lessThan(item.requestedQuantity)) {
        throw new BadRequestException(
          `Insufficient stock in source branch for SKU ${item.variant.sku} (available: ${avail.toString()}, requested: ${item.requestedQuantity.toString()})`,
        );
      }
      if (item.batchId) {
        const batch = await this.prisma.inventoryBatch.findUnique({
          where: { id: item.batchId },
        });
        if (
          !batch ||
          computeBatchStatus(
            new Prisma.Decimal(batch.quantityAvailable),
            batch.expiryDate,
          ) === 'EXPIRED'
        ) {
          throw new BadRequestException(
            'Cannot submit transfer containing expired batch stock',
          );
        }
      }
    }

    return this.prisma.stockTransfer.update({
      where: { id: transferId },
      data: {
        status: 'PENDING_APPROVAL',
        submittedAt: new Date(),
      },
    });
  }

  async approveTransfer(context: FullTenantContext, transferId: string) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );
    if (transfer.status !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        'Only PENDING_APPROVAL transfers can be approved',
      );
    }

    const updated = await this.prisma.stockTransfer.update({
      where: { id: transferId },
      data: {
        status: 'APPROVED',
        approvedById: context.userId,
        approvedAt: new Date(),
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: transfer.sourceBranchId,
      actorUserId: context.userId,
      action: 'STOCK_TRANSFER_APPROVED',
      entityType: 'StockTransfer',
      entityId: transferId,
      metadata: { transferNumber: transfer.transferNumber },
    });

    return updated;
  }

  async dispatchTransfer(context: FullTenantContext, transferId: string) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );
    this.assertBranchPermitted(context, transfer.sourceBranchId, 'source');

    if (transfer.status !== 'APPROVED') {
      throw new ConflictException('Only APPROVED transfers can be dispatched');
    }
    if (
      !transfer.sourceBranch.isActive ||
      !transfer.destinationBranch.isActive
    ) {
      throw new BadRequestException(
        'Cannot dispatch transfer when source or destination branch is inactive',
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const item of transfer.items) {
        const mutation = await this.movementService.applyStockMutation(tx, {
          organizationId: context.organizationId,
          branchId: transfer.sourceBranchId,
          variantId: item.variantId,
          batchId: item.batchId ?? null,
          movementType: 'TRANSFER_OUT',
          quantityDelta: new Prisma.Decimal(item.requestedQuantity).negated(),
          referenceType: 'StockTransfer',
          referenceId: transfer.id,
          referenceNumber: transfer.transferNumber,
          reason: `Dispatched transfer ${transfer.transferNumber} to ${transfer.destinationBranch.name}`,
          performedById: context.userId,
        });

        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: {
            dispatchedQuantity: item.requestedQuantity,
            unitCost: mutation.inventory.averageUnitCost,
          },
        });
      }

      return tx.stockTransfer.update({
        where: { id: transfer.id },
        data: {
          status: 'DISPATCHED',
          dispatchedById: context.userId,
          dispatchedAt: new Date(),
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: transfer.sourceBranchId,
      actorUserId: context.userId,
      action: 'STOCK_TRANSFER_DISPATCHED',
      entityType: 'StockTransfer',
      entityId: transfer.id,
      metadata: { transferNumber: transfer.transferNumber },
    });

    return updated;
  }

  async receiveTransfer(
    context: FullTenantContext,
    transferId: string,
    dto: ReceiveTransferDto,
  ) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );
    this.assertBranchPermitted(
      context,
      transfer.destinationBranchId,
      'destination',
    );

    if (
      transfer.status !== 'DISPATCHED' &&
      transfer.status !== 'PARTIALLY_RECEIVED'
    ) {
      throw new ConflictException(
        `Transfer in status "${transfer.status}" cannot be received`,
      );
    }
    if (!transfer.destinationBranch.isActive) {
      throw new BadRequestException(
        'Inactive destination branch cannot receive stock transfers',
      );
    }

    const itemsById = new Map(transfer.items.map((i) => [i.id, i]));

    const updated = await this.prisma.$transaction(async (tx) => {
      for (const rec of dto.items) {
        const item = itemsById.get(rec.itemId);
        if (!item) {
          throw new NotFoundException(`Transfer item ${rec.itemId} not found`);
        }

        const receiveNow = new Prisma.Decimal(rec.receivedQuantity);
        const damagedNow = new Prisma.Decimal(rec.damagedQuantity ?? '0');
        if (receiveNow.isNegative() || damagedNow.isNegative()) {
          throw new BadRequestException(
            'Received and damaged quantities cannot be negative',
          );
        }

        const alreadyAccounted = new Prisma.Decimal(item.receivedQuantity).plus(
          item.damagedQuantity,
        );
        const remaining = new Prisma.Decimal(item.dispatchedQuantity).minus(
          alreadyAccounted,
        );
        const incomingTotal = receiveNow.plus(damagedNow);

        if (incomingTotal.greaterThan(remaining)) {
          throw new BadRequestException(
            `Cannot receive/damage more than remaining dispatched quantity (${remaining.toString()}) for SKU ${item.variant.sku}`,
          );
        }

        if (receiveNow.greaterThan(0)) {
          await this.movementService.applyStockMutation(tx, {
            organizationId: context.organizationId,
            branchId: transfer.destinationBranchId,
            variantId: item.variantId,
            movementType: 'TRANSFER_IN',
            quantityDelta: receiveNow,
            unitCost: item.unitCost,
            referenceType: 'StockTransfer',
            referenceId: transfer.id,
            referenceNumber: transfer.transferNumber,
            reason: `Received transfer ${transfer.transferNumber} from ${transfer.sourceBranch.name}`,
            notes: rec.notes?.trim() || dto.notes?.trim() || null,
            performedById: context.userId,
          });
        }

        const nextReceived = new Prisma.Decimal(item.receivedQuantity).plus(
          receiveNow,
        );
        const nextDamaged = new Prisma.Decimal(item.damagedQuantity).plus(
          damagedNow,
        );
        const nextShortage = new Prisma.Decimal(item.dispatchedQuantity).minus(
          nextReceived.plus(nextDamaged),
        );

        await tx.stockTransferItem.update({
          where: { id: item.id },
          data: {
            receivedQuantity: nextReceived,
            damagedQuantity: nextDamaged,
            shortageQuantity: nextShortage,
            ...(rec.notes ? { notes: rec.notes.trim() } : {}),
          },
        });
      }

      const refreshedItems = await tx.stockTransferItem.findMany({
        where: { transferId: transfer.id },
      });

      const allSettled = refreshedItems.every((i) =>
        new Prisma.Decimal(i.receivedQuantity)
          .plus(i.damagedQuantity)
          .greaterThanOrEqualTo(i.dispatchedQuantity),
      );

      return tx.stockTransfer.update({
        where: { id: transfer.id },
        data: {
          status: allSettled ? 'RECEIVED' : 'PARTIALLY_RECEIVED',
          receivedById: context.userId,
          receivedAt: new Date(),
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: transfer.destinationBranchId,
      actorUserId: context.userId,
      action: 'STOCK_TRANSFER_RECEIVED',
      entityType: 'StockTransfer',
      entityId: transfer.id,
      metadata: {
        transferNumber: transfer.transferNumber,
        status: updated.status,
      },
    });

    return updated;
  }

  async cancelTransfer(
    context: FullTenantContext,
    transferId: string,
    dto: CancelTransferDto,
  ) {
    const transfer = await this.ensureTransferInOrg(
      context.organizationId,
      transferId,
    );
    this.assertBranchPermitted(context, transfer.sourceBranchId, 'source');

    if (
      transfer.status === 'DISPATCHED' ||
      transfer.status === 'PARTIALLY_RECEIVED' ||
      transfer.status === 'RECEIVED' ||
      transfer.status === 'CANCELLED'
    ) {
      throw new ConflictException(
        `Cannot cancel a transfer in "${transfer.status}" state`,
      );
    }

    const updated = await this.prisma.stockTransfer.update({
      where: { id: transfer.id },
      data: {
        status: 'CANCELLED',
        cancelledById: context.userId,
        cancelledAt: new Date(),
        cancellationReason: dto.reason.trim(),
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: transfer.sourceBranchId,
      actorUserId: context.userId,
      action: 'STOCK_TRANSFER_CANCELLED',
      entityType: 'StockTransfer',
      entityId: transfer.id,
      metadata: { reason: dto.reason.trim() },
    });

    return updated;
  }
}
