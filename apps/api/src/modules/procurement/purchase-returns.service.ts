import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, PurchaseReturnStatus } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import {
  CreatePurchaseReturnDto,
  ListPurchaseReturnsQueryDto,
  RejectPurchaseReturnDto,
} from './dto/procurement.dto';

@Injectable()
export class PurchaseReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: CatalogSequenceService,
    private readonly movementService: InventoryMovementService,
    private readonly auditService: AuditService,
  ) {}

  private resolveBranchScope(
    context: FullTenantContext,
    requestedBranchId?: string,
  ): string[] | undefined {
    const canAll = context.isOwner || context.isSuperAdmin;
    if (requestedBranchId) {
      if (!canAll && !context.authorizedBranchIds.includes(requestedBranchId)) {
        throw new ForbiddenException('Access to requested branch is denied');
      }
      return [requestedBranchId];
    }
    return canAll ? undefined : context.authorizedBranchIds;
  }

  private assertBranchPermitted(context: FullTenantContext, branchId: string) {
    if (
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(branchId)
    ) {
      throw new ForbiddenException('Access to return branch is denied');
    }
  }

  async listReturns(
    context: FullTenantContext,
    query: ListPurchaseReturnsQueryDto,
  ) {
    const scopedBranches = this.resolveBranchScope(context, query.branchId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.PurchaseReturnWhereInput = {
      organizationId: context.organizationId,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.purchaseReturn.count({ where }),
      this.prisma.purchaseReturn.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
          grn: { select: { id: true, grnNumber: true } },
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

  async getReturnDetails(context: FullTenantContext, returnId: string) {
    const ret = await this.prisma.purchaseReturn.findFirst({
      where: { id: returnId, organizationId: context.organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        supplier: true,
        purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
        grn: { select: { id: true, grnNumber: true } },
        createdBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        approvedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        dispatchedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                productCode: true,
                name: true,
                inventoryUnit: true,
              },
            },
            productVariant: {
              select: { id: true, sku: true, variantName: true },
            },
            inventoryBatch: {
              select: { id: true, batchNumber: true, expiryDate: true },
            },
          },
        },
      },
    });
    if (!ret) {
      throw new NotFoundException('Purchase return not found');
    }
    this.assertBranchPermitted(context, ret.branchId);
    return ret;
  }

  async createReturn(context: FullTenantContext, dto: CreatePurchaseReturnDto) {
    const branchId = dto.branchId ?? context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('branchId or X-Branch-Id is required');
    }
    this.assertBranchPermitted(context, branchId);

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException(
        'Purchase return must include at least one item',
      );
    }

    const [branch, supplier] = await Promise.all([
      this.prisma.branch.findFirst({
        where: {
          id: branchId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
      this.prisma.supplier.findFirst({
        where: {
          id: dto.supplierId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
    ]);

    if (!branch || !branch.isActive) {
      throw new BadRequestException('Branch is invalid or inactive');
    }
    if (!supplier) {
      throw new NotFoundException('Supplier not found in organization');
    }

    if (dto.purchaseOrderId) {
      const po = await this.prisma.purchaseOrder.findFirst({
        where: {
          id: dto.purchaseOrderId,
          organizationId: context.organizationId,
          supplierId: supplier.id,
          deletedAt: null,
        },
      });
      if (!po) {
        throw new NotFoundException(
          'Referenced purchase order not found for supplier in organization',
        );
      }
    }

    let grnItemsByVariant: Map<string, Prisma.Decimal> | null = null;
    if (dto.grnId) {
      const grn = await this.prisma.goodsReceivedNote.findFirst({
        where: {
          id: dto.grnId,
          organizationId: context.organizationId,
          supplierId: supplier.id,
          branchId,
        },
        include: { items: true },
      });
      if (
        !grn ||
        (grn.status !== 'ACCEPTED' && grn.status !== 'PARTIALLY_ACCEPTED')
      ) {
        throw new BadRequestException(
          'Referenced GRN must be accepted for this supplier and branch',
        );
      }

      const existingReturnItems = await this.prisma.purchaseReturnItem.findMany(
        {
          where: {
            organizationId: context.organizationId,
            purchaseReturn: {
              grnId: grn.id,
              status: { notIn: ['REJECTED', 'CANCELLED'] },
            },
          },
          select: {
            productVariantId: true,
            quantity: true,
            unitConversionFactor: true,
          },
        },
      );
      const returnedByVariant = new Map<string, Prisma.Decimal>();
      for (const ri of existingReturnItems) {
        const cur =
          returnedByVariant.get(ri.productVariantId) ?? new Prisma.Decimal('0');
        returnedByVariant.set(
          ri.productVariantId,
          cur.plus(
            new Prisma.Decimal(ri.quantity).mul(ri.unitConversionFactor),
          ),
        );
      }

      grnItemsByVariant = new Map<string, Prisma.Decimal>();
      for (const gi of grn.items) {
        const current =
          grnItemsByVariant.get(gi.productVariantId) ?? new Prisma.Decimal('0');
        const acceptedBaseQty = new Prisma.Decimal(gi.acceptedQuantity).mul(
          gi.unitConversionFactor,
        );
        grnItemsByVariant.set(
          gi.productVariantId,
          current.plus(acceptedBaseQty),
        );
      }
      for (const [vId, accepted] of grnItemsByVariant.entries()) {
        const alreadyReturned =
          returnedByVariant.get(vId) ?? new Prisma.Decimal('0');
        grnItemsByVariant.set(vId, accepted.minus(alreadyReturned));
      }
    }

    let totalAmount = new Prisma.Decimal('0.00');
    const preparedItems: Prisma.PurchaseReturnItemUncheckedCreateWithoutPurchaseReturnInput[] =
      [];

    for (const item of dto.items) {
      const variant = await this.prisma.productVariant.findFirst({
        where: {
          id: item.productVariantId,
          productId: item.productId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        include: { product: { select: { inventoryUnit: true } } },
      });
      if (!variant) {
        throw new NotFoundException(
          `Variant ${item.productVariantId} not found for product ${item.productId}`,
        );
      }

      const qty = new Prisma.Decimal(item.quantity);
      if (qty.lessThanOrEqualTo(0)) {
        throw new BadRequestException(
          'Return quantity must be greater than zero',
        );
      }
      const unitCost = new Prisma.Decimal(item.unitCost);
      if (unitCost.isNegative()) {
        throw new BadRequestException('unitCost cannot be negative');
      }

      const unit = item.unit ?? variant.product.inventoryUnit;
      const conversionFactor = new Prisma.Decimal(
        item.unitConversionFactor ?? '1',
      );
      if (
        unit !== variant.product.inventoryUnit &&
        !item.unitConversionFactor
      ) {
        throw new BadRequestException(
          `unitConversionFactor is required when return unit (${unit}) differs from inventory unit (${variant.product.inventoryUnit})`,
        );
      }
      if (conversionFactor.lessThanOrEqualTo(0)) {
        throw new BadRequestException(
          'unitConversionFactor must be greater than zero',
        );
      }

      const baseStockQty = qty
        .mul(conversionFactor)
        .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);

      if (grnItemsByVariant) {
        const remainingGrnQty =
          grnItemsByVariant.get(item.productVariantId) ??
          new Prisma.Decimal('0');
        if (baseStockQty.greaterThan(remainingGrnQty)) {
          throw new BadRequestException(
            `Return quantity (${baseStockQty.toString()} base units) exceeds eligible remaining accepted GRN quantity (${remainingGrnQty.toString()})`,
          );
        }
        grnItemsByVariant.set(
          item.productVariantId,
          remainingGrnQty.minus(baseStockQty),
        );
      }

      const branchInv = await this.prisma.branchInventory.findUnique({
        where: {
          branchId_variantId: {
            branchId,
            variantId: item.productVariantId,
          },
        },
      });
      const avail = branchInv
        ? new Prisma.Decimal(branchInv.availableQuantity)
        : new Prisma.Decimal('0');
      if (baseStockQty.greaterThan(avail)) {
        throw new BadRequestException(
          `Insufficient available branch stock (${avail.toString()}) to return ${baseStockQty.toString()} units of SKU ${variant.sku}`,
        );
      }

      if (item.inventoryBatchId) {
        const batch = await this.prisma.inventoryBatch.findFirst({
          where: {
            id: item.inventoryBatchId,
            organizationId: context.organizationId,
            branchId,
            variantId: item.productVariantId,
          },
        });
        if (!batch) {
          throw new NotFoundException(
            'Referenced inventory batch not found in this branch for SKU',
          );
        }
        if (baseStockQty.greaterThan(batch.quantityAvailable)) {
          throw new BadRequestException(
            `Return quantity (${baseStockQty.toString()}) exceeds batch available quantity (${batch.quantityAvailable.toString()})`,
          );
        }
      }

      totalAmount = totalAmount.plus(
        qty.mul(unitCost).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
      );

      preparedItems.push({
        organizationId: context.organizationId,
        productId: item.productId,
        productVariantId: item.productVariantId,
        inventoryBatchId: item.inventoryBatchId ?? null,
        quantity: qty,
        unit,
        unitConversionFactor: conversionFactor,
        unitCost,
        reason: item.reason.trim(),
        condition: item.condition ?? 'DEFECTIVE',
        notes: item.notes?.trim() || null,
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const returnNumber = await this.sequenceService.allocateNext(
        context.organizationId,
        'PURCHASE_RETURN',
        'PRT',
        tx,
      );

      return tx.purchaseReturn.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          supplierId: supplier.id,
          purchaseOrderId: dto.purchaseOrderId ?? null,
          grnId: dto.grnId ?? null,
          returnNumber,
          returnDate: dto.returnDate ? new Date(dto.returnDate) : new Date(),
          reason: dto.reason.trim(),
          status: 'DRAFT',
          notes: dto.notes?.trim() || null,
          totalAmount,
          createdById: context.userId,
          items: { create: preparedItems },
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_RETURN_CREATED',
      entityType: 'PurchaseReturn',
      entityId: created.id,
      metadata: {
        returnNumber: created.returnNumber,
        totalAmount: totalAmount.toFixed(2),
      },
    });

    return created;
  }

  async submitReturn(context: FullTenantContext, returnId: string) {
    const ret = await this.getReturnDetails(context, returnId);
    if (ret.status !== 'DRAFT') {
      throw new ConflictException(
        `Purchase return in status "${ret.status}" cannot be submitted`,
      );
    }
    return this.prisma.purchaseReturn.update({
      where: { id: ret.id },
      data: { status: 'PENDING_APPROVAL' },
    });
  }

  async approveReturn(context: FullTenantContext, returnId: string) {
    const ret = await this.getReturnDetails(context, returnId);
    if (ret.status !== 'DRAFT' && ret.status !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        `Purchase return in status "${ret.status}" cannot be approved`,
      );
    }
    const updated = await this.prisma.purchaseReturn.update({
      where: { id: ret.id },
      data: {
        status: 'APPROVED',
        approvedById: context.userId,
        approvedAt: new Date(),
      },
    });
    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: ret.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_RETURN_APPROVED',
      entityType: 'PurchaseReturn',
      entityId: ret.id,
      metadata: { returnNumber: ret.returnNumber },
    });
    return updated;
  }

  async rejectReturn(
    context: FullTenantContext,
    returnId: string,
    dto: RejectPurchaseReturnDto,
  ) {
    const ret = await this.getReturnDetails(context, returnId);
    if (ret.status !== 'DRAFT' && ret.status !== 'PENDING_APPROVAL') {
      throw new ConflictException(
        `Purchase return in status "${ret.status}" cannot be rejected`,
      );
    }
    return this.prisma.purchaseReturn.update({
      where: { id: ret.id },
      data: {
        status: 'REJECTED',
        rejectedAt: new Date(),
        rejectionReason: dto.reason.trim(),
      },
    });
  }

  async dispatchReturn(context: FullTenantContext, returnId: string) {
    const preCheck = await this.getReturnDetails(context, returnId);

    const updatedId = await this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; status: PurchaseReturnStatus }>
      >`
        SELECT "id", "status"
        FROM "purchase_returns"
        WHERE "id" = ${returnId}::uuid
          AND "organization_id" = ${context.organizationId}::uuid
        FOR UPDATE
      `;
      if (locked.length === 0) {
        throw new NotFoundException('Purchase return not found');
      }
      if (locked[0].status !== 'APPROVED') {
        throw new ConflictException(
          `Only APPROVED purchase returns can be dispatched (current: ${locked[0].status})`,
        );
      }

      const ret = await tx.purchaseReturn.findUniqueOrThrow({
        where: { id: returnId },
        include: { items: true },
      });

      for (const item of ret.items) {
        const conversionFactor = new Prisma.Decimal(item.unitConversionFactor);
        const stockOutQty = new Prisma.Decimal(item.quantity)
          .mul(conversionFactor)
          .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
        const inventoryUnitCost = new Prisma.Decimal(item.unitCost)
          .div(conversionFactor)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        await this.movementService.applyStockMutation(tx, {
          organizationId: context.organizationId,
          branchId: ret.branchId,
          variantId: item.productVariantId,
          batchId: item.inventoryBatchId,
          movementType: 'PURCHASE_RETURN',
          quantityDelta: stockOutQty.neg(),
          unitCost: inventoryUnitCost,
          referenceType: 'PurchaseReturn',
          referenceId: ret.id,
          referenceNumber: ret.returnNumber,
          reason: `Purchase return ${ret.returnNumber} dispatched: ${item.reason}`,
          notes: item.notes,
          performedById: context.userId,
          allowExpiredBatchOutbound: true,
        });
      }

      await tx.purchaseReturn.update({
        where: { id: ret.id },
        data: {
          status: 'DISPATCHED',
          dispatchedById: context.userId,
          dispatchedAt: new Date(),
        },
      });

      return ret.id;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: preCheck.branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_RETURN_DISPATCHED',
      entityType: 'PurchaseReturn',
      entityId: updatedId,
      metadata: { returnNumber: preCheck.returnNumber },
    });

    return this.getReturnDetails(context, updatedId);
  }

  async confirmBySupplier(context: FullTenantContext, returnId: string) {
    const ret = await this.getReturnDetails(context, returnId);
    if (ret.status !== 'DISPATCHED') {
      throw new ConflictException(
        `Only DISPATCHED purchase returns can be confirmed by supplier (current: ${ret.status})`,
      );
    }
    return this.prisma.purchaseReturn.update({
      where: { id: ret.id },
      data: {
        status: 'CONFIRMED_BY_SUPPLIER',
        confirmedAt: new Date(),
      },
    });
  }
}
