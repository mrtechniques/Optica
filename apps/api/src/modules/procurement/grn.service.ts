import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { GrnStatus, Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CatalogSequenceService } from '../catalog/catalog-sequence.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import {
  AcceptGrnDto,
  CreateGrnDto,
  ListGrnsQueryDto,
  RejectGrnDto,
} from './dto/procurement.dto';

@Injectable()
export class GrnService {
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
      throw new ForbiddenException('Access to GRN branch is denied');
    }
  }

  private toNonNegativeDec(
    val: string | undefined,
    fieldName: string,
    defaultVal = new Prisma.Decimal('0'),
  ): Prisma.Decimal {
    if (val === undefined || val === '') return defaultVal;
    const dec = new Prisma.Decimal(val);
    if (dec.isNegative()) {
      throw new BadRequestException(`${fieldName} cannot be negative`);
    }
    return dec;
  }

  async listGrns(context: FullTenantContext, query: ListGrnsQueryDto) {
    const scopedBranches = this.resolveBranchScope(context, query.branchId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: Prisma.GoodsReceivedNoteWhereInput = {
      organizationId: context.organizationId,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.purchaseOrderId
        ? { purchaseOrderId: query.purchaseOrderId }
        : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.goodsReceivedNote.count({ where }),
      this.prisma.goodsReceivedNote.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          purchaseOrder: {
            select: { id: true, purchaseOrderNumber: true, status: true },
          },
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

  async getGrnDetails(context: FullTenantContext, grnId: string) {
    const grn = await this.prisma.goodsReceivedNote.findFirst({
      where: { id: grnId, organizationId: context.organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        supplier: true,
        purchaseOrder: {
          select: { id: true, purchaseOrderNumber: true, status: true },
        },
        receivedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        inspectedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        acceptedBy: {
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
                requiresBatchTracking: true,
                requiresExpiryTracking: true,
              },
            },
            productVariant: {
              select: { id: true, sku: true, barcode: true, variantName: true },
            },
            inventoryBatch: {
              select: {
                id: true,
                batchNumber: true,
                expiryDate: true,
                quantityAvailable: true,
              },
            },
          },
        },
      },
    });
    if (!grn) {
      throw new NotFoundException('Goods Received Note (GRN) not found');
    }
    this.assertBranchPermitted(context, grn.branchId);
    return grn;
  }

  async createGrn(
    context: FullTenantContext,
    dto: CreateGrnDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: {
        id: dto.purchaseOrderId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        items: {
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
        },
      },
    });
    if (!po) {
      throw new NotFoundException('Purchase order not found in organization');
    }

    const branchId = dto.branchId ?? po.branchId;
    if (branchId !== po.branchId) {
      throw new BadRequestException(
        'GRN receiving branch must match the purchase order branch',
      );
    }
    this.assertBranchPermitted(context, branchId);

    if (po.status !== 'APPROVED' && po.status !== 'PARTIALLY_RECEIVED') {
      throw new ConflictException(
        `GRN can only be created against APPROVED or PARTIALLY_RECEIVED purchase orders (current: ${po.status})`,
      );
    }

    if (!dto.items || dto.items.length === 0) {
      throw new BadRequestException('GRN must include at least one item');
    }

    const poItemsById = new Map(po.items.map((i) => [i.id, i]));
    const seenPoItemIds = new Set<string>();

    const pendingGrns = await this.prisma.goodsReceivedNoteItem.groupBy({
      by: ['purchaseOrderItemId'],
      where: {
        organizationId: context.organizationId,
        purchaseOrderItemId: {
          in: dto.items.map((i) => i.purchaseOrderItemId),
        },
        grn: { status: { in: ['DRAFT', 'PENDING_INSPECTION'] } },
      },
      _sum: { acceptedQuantity: true },
    });
    const pendingAcceptedByPoItem = new Map(
      pendingGrns.map((r) => [
        r.purchaseOrderItemId,
        r._sum.acceptedQuantity ?? new Prisma.Decimal('0'),
      ]),
    );

    const preparedItems = dto.items.map((item) => {
      if (seenPoItemIds.has(item.purchaseOrderItemId)) {
        throw new ConflictException(
          'Duplicate purchaseOrderItemId in GRN items',
        );
      }
      seenPoItemIds.add(item.purchaseOrderItemId);

      const poItem = poItemsById.get(item.purchaseOrderItemId);
      if (!poItem) {
        throw new NotFoundException(
          `Purchase order item ${item.purchaseOrderItemId} does not belong to this PO`,
        );
      }

      const receivedQty = this.toNonNegativeDec(
        item.receivedQuantity,
        'receivedQuantity',
      );
      const acceptedQty = this.toNonNegativeDec(
        item.acceptedQuantity,
        'acceptedQuantity',
      );
      const rejectedQty = this.toNonNegativeDec(
        item.rejectedQuantity,
        'rejectedQuantity',
      );
      const damagedQty = this.toNonNegativeDec(
        item.damagedQuantity,
        'damagedQuantity',
      );

      if (receivedQty.lessThanOrEqualTo(0)) {
        throw new BadRequestException(
          'receivedQuantity must be greater than zero',
        );
      }
      if (
        acceptedQty.plus(rejectedQty).plus(damagedQty).greaterThan(receivedQty)
      ) {
        throw new BadRequestException(
          'acceptedQuantity + rejectedQuantity + damagedQuantity cannot exceed receivedQuantity',
        );
      }

      const orderedQty = new Prisma.Decimal(poItem.orderedQuantity);
      const alreadyReceived = new Prisma.Decimal(poItem.receivedQuantity);
      const cancelledQty = new Prisma.Decimal(poItem.cancelledQuantity);
      const inFlightPending =
        pendingAcceptedByPoItem.get(poItem.id) ?? new Prisma.Decimal('0');
      const remainingAllowable = orderedQty
        .minus(cancelledQty)
        .minus(alreadyReceived)
        .minus(inFlightPending);

      if (acceptedQty.greaterThan(remainingAllowable)) {
        throw new BadRequestException(
          `Accepted quantity (${acceptedQty.toString()}) exceeds remaining deliverable quantity (${remainingAllowable.toString()}) for item ${poItem.description ?? poItem.id}`,
        );
      }

      if (
        acceptedQty.greaterThan(0) &&
        poItem.product.requiresBatchTracking &&
        !item.batchNumber?.trim()
      ) {
        throw new BadRequestException(
          `Batch number is required for batch-tracked product "${poItem.product.name}"`,
        );
      }
      if (
        acceptedQty.greaterThan(0) &&
        poItem.product.requiresExpiryTracking &&
        !item.expiryDate
      ) {
        throw new BadRequestException(
          `Expiry date is required for expiry-tracked product "${poItem.product.name}"`,
        );
      }

      const purchaseUnitCost =
        item.purchaseUnitCost !== undefined
          ? this.toNonNegativeDec(item.purchaseUnitCost, 'purchaseUnitCost')
          : new Prisma.Decimal(poItem.unitPrice);

      return {
        organizationId: context.organizationId,
        purchaseOrderItemId: poItem.id,
        productId: poItem.productId,
        productVariantId: poItem.productVariantId,
        orderedQuantity: orderedQty,
        previouslyReceivedQuantity: alreadyReceived,
        receivedQuantity: receivedQty,
        acceptedQuantity: acceptedQty,
        rejectedQuantity: rejectedQty,
        damagedQuantity: damagedQty,
        unit: poItem.unit,
        unitConversionFactor: poItem.unitConversionFactor,
        batchNumber: item.batchNumber?.trim() || null,
        manufactureDate: item.manufactureDate
          ? new Date(item.manufactureDate)
          : null,
        expiryDate: item.expiryDate ? new Date(item.expiryDate) : null,
        purchaseUnitCost,
        rejectionReason: item.rejectionReason?.trim() || null,
        remarks: item.remarks?.trim() || null,
      };
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const grnNumber = await this.sequenceService.allocateNext(
        context.organizationId,
        'GRN',
        'GRN',
        tx,
      );

      return tx.goodsReceivedNote.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          supplierId: po.supplierId,
          purchaseOrderId: po.id,
          grnNumber,
          receivedDate: dto.receivedDate
            ? new Date(dto.receivedDate)
            : new Date(),
          supplierDeliveryNoteNumber:
            dto.supplierDeliveryNoteNumber?.trim() || null,
          supplierInvoiceReference:
            dto.supplierInvoiceReference?.trim() || null,
          status: 'DRAFT',
          receivedById: context.userId,
          remarks: dto.remarks?.trim() || null,
          items: { create: preparedItems },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          purchaseOrder: {
            select: { id: true, purchaseOrderNumber: true, status: true },
          },
          items: true,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'GRN_CREATED',
      entityType: 'GoodsReceivedNote',
      entityId: created.id,
      metadata: {
        grnNumber: created.grnNumber,
        purchaseOrderId: po.id,
        purchaseOrderNumber: po.purchaseOrderNumber,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return created;
  }

  async submitForInspection(context: FullTenantContext, grnId: string) {
    const grn = await this.prisma.goodsReceivedNote.findFirst({
      where: { id: grnId, organizationId: context.organizationId },
    });
    if (!grn) {
      throw new NotFoundException('Goods Received Note (GRN) not found');
    }
    this.assertBranchPermitted(context, grn.branchId);
    if (grn.status !== 'DRAFT') {
      throw new ConflictException(
        `GRN in status "${grn.status}" cannot be submitted for inspection`,
      );
    }

    return this.prisma.goodsReceivedNote.update({
      where: { id: grn.id },
      data: {
        status: 'PENDING_INSPECTION',
        inspectedById: context.userId,
      },
    });
  }

  async acceptGrn(
    context: FullTenantContext,
    grnId: string,
    dto: AcceptGrnDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const preCheck = await this.prisma.goodsReceivedNote.findFirst({
      where: { id: grnId, organizationId: context.organizationId },
    });
    if (!preCheck) {
      throw new NotFoundException('Goods Received Note (GRN) not found');
    }
    this.assertBranchPermitted(context, preCheck.branchId);

    const idemKey = dto.idempotencyKey?.trim() || null;
    if (idemKey) {
      const sameKey = await this.prisma.goodsReceivedNote.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: idemKey,
        },
        include: { items: true },
      });
      if (sameKey) {
        if (sameKey.id === grnId) {
          return this.getGrnDetails(context, grnId);
        }
        throw new ConflictException(
          'Idempotency key has already been used by another GRN',
        );
      }
    }

    const overridesByItemId = new Map(
      (dto.items ?? []).map((i) => [i.grnItemId, i]),
    );

    const resultId = await this.prisma.$transaction(async (tx) => {
      const lockedRows = await tx.$queryRaw<
        Array<{ id: string; status: GrnStatus; idempotency_key: string | null }>
      >`
        SELECT "id", "status", "idempotency_key"
        FROM "goods_received_notes"
        WHERE "id" = ${grnId}::uuid
          AND "organization_id" = ${context.organizationId}::uuid
        FOR UPDATE
      `;
      if (lockedRows.length === 0) {
        throw new NotFoundException('Goods Received Note (GRN) not found');
      }

      const locked = lockedRows[0];
      if (
        locked.status === 'ACCEPTED' ||
        locked.status === 'PARTIALLY_ACCEPTED'
      ) {
        if (idemKey && locked.idempotency_key === idemKey) {
          return locked.id;
        }
        throw new ConflictException(
          'GRN has already been accepted into inventory',
        );
      }
      if (locked.status !== 'DRAFT' && locked.status !== 'PENDING_INSPECTION') {
        throw new ConflictException(
          `GRN in status "${locked.status}" cannot be accepted`,
        );
      }

      const grn = await tx.goodsReceivedNote.findUniqueOrThrow({
        where: { id: grnId },
        include: {
          purchaseOrder: { include: { items: true } },
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  requiresBatchTracking: true,
                  requiresExpiryTracking: true,
                },
              },
              purchaseOrderItem: true,
            },
          },
        },
      });

      if (
        grn.purchaseOrder.status !== 'APPROVED' &&
        grn.purchaseOrder.status !== 'PARTIALLY_RECEIVED'
      ) {
        throw new ConflictException(
          `Cannot accept GRN for purchase order in status "${grn.purchaseOrder.status}"`,
        );
      }

      let totalAcceptedAcrossGrn = new Prisma.Decimal('0');
      let anyRejectedOrDamaged = false;

      const todayUtc = new Date(
        Date.UTC(
          new Date().getUTCFullYear(),
          new Date().getUTCMonth(),
          new Date().getUTCDate(),
        ),
      );

      for (const item of grn.items) {
        const override = overridesByItemId.get(item.id);
        const receivedQty = new Prisma.Decimal(item.receivedQuantity);
        const acceptedQty =
          override?.acceptedQuantity !== undefined
            ? this.toNonNegativeDec(
                override.acceptedQuantity,
                'acceptedQuantity',
              )
            : new Prisma.Decimal(item.acceptedQuantity);
        const rejectedQty =
          override?.rejectedQuantity !== undefined
            ? this.toNonNegativeDec(
                override.rejectedQuantity,
                'rejectedQuantity',
              )
            : new Prisma.Decimal(item.rejectedQuantity);
        const damagedQty =
          override?.damagedQuantity !== undefined
            ? this.toNonNegativeDec(override.damagedQuantity, 'damagedQuantity')
            : new Prisma.Decimal(item.damagedQuantity);

        if (
          acceptedQty
            .plus(rejectedQty)
            .plus(damagedQty)
            .greaterThan(receivedQty)
        ) {
          throw new BadRequestException(
            `accepted + rejected + damaged exceeds received quantity (${receivedQty.toString()})`,
          );
        }

        const poItem = item.purchaseOrderItem;
        const remainingForPoItem = new Prisma.Decimal(poItem.orderedQuantity)
          .minus(poItem.cancelledQuantity)
          .minus(poItem.receivedQuantity);
        if (acceptedQty.greaterThan(remainingForPoItem)) {
          throw new BadRequestException(
            `Accepted quantity (${acceptedQty.toString()}) exceeds remaining PO quantity (${remainingForPoItem.toString()})`,
          );
        }

        if (rejectedQty.greaterThan(0) || damagedQty.greaterThan(0)) {
          anyRejectedOrDamaged = true;
        }
        totalAcceptedAcrossGrn = totalAcceptedAcrossGrn.plus(acceptedQty);

        const batchNumber =
          override?.batchNumber !== undefined
            ? override.batchNumber.trim() || null
            : item.batchNumber;
        const manufactureDate =
          override?.manufactureDate !== undefined
            ? override.manufactureDate
              ? new Date(override.manufactureDate)
              : null
            : item.manufactureDate;
        const expiryDate =
          override?.expiryDate !== undefined
            ? override.expiryDate
              ? new Date(override.expiryDate)
              : null
            : item.expiryDate;
        const rejectionReason =
          override?.rejectionReason !== undefined
            ? override.rejectionReason.trim() || null
            : item.rejectionReason;

        let inventoryBatchId: string | null = item.inventoryBatchId;

        if (acceptedQty.greaterThan(0)) {
          if (item.product.requiresBatchTracking && !batchNumber) {
            throw new BadRequestException(
              `Batch number is required before accepting "${item.product.name}"`,
            );
          }
          if (item.product.requiresExpiryTracking && !expiryDate) {
            throw new BadRequestException(
              `Expiry date is required before accepting "${item.product.name}"`,
            );
          }
          if (expiryDate && expiryDate.getTime() < todayUtc.getTime()) {
            throw new BadRequestException(
              `Expired stock (expiry ${expiryDate.toISOString().slice(0, 10)}) cannot be accepted into saleable inventory; mark as rejected/damaged instead`,
            );
          }

          const conversionFactor = new Prisma.Decimal(
            item.unitConversionFactor,
          );
          const stockDelta = acceptedQty
            .mul(conversionFactor)
            .toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);
          const inventoryUnitCost = new Prisma.Decimal(item.purchaseUnitCost)
            .div(conversionFactor)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

          if (batchNumber) {
            const existingBatch = await tx.inventoryBatch.findUnique({
              where: {
                branchId_variantId_batchNumber: {
                  branchId: grn.branchId,
                  variantId: item.productVariantId,
                  batchNumber,
                },
              },
            });

            if (existingBatch) {
              const updatedBatch = await tx.inventoryBatch.update({
                where: { id: existingBatch.id },
                data: {
                  quantityReceived: new Prisma.Decimal(
                    existingBatch.quantityReceived,
                  ).plus(stockDelta),
                  purchaseCost: inventoryUnitCost,
                  ...(manufactureDate
                    ? { manufacturingDate: manufactureDate }
                    : {}),
                  ...(expiryDate ? { expiryDate } : {}),
                },
              });
              inventoryBatchId = updatedBatch.id;
            } else {
              const createdBatch = await tx.inventoryBatch.create({
                data: {
                  organizationId: context.organizationId,
                  branchId: grn.branchId,
                  variantId: item.productVariantId,
                  batchNumber,
                  manufacturingDate: manufactureDate,
                  expiryDate,
                  quantityReceived: stockDelta,
                  quantityAvailable: new Prisma.Decimal('0'),
                  purchaseCost: inventoryUnitCost,
                  status: 'ACTIVE',
                  createdById: context.userId,
                },
              });
              inventoryBatchId = createdBatch.id;
            }
          }

          // Strictly route all stock & batch quantity updates through InventoryMovementService
          await this.movementService.applyStockMutation(tx, {
            organizationId: context.organizationId,
            branchId: grn.branchId,
            variantId: item.productVariantId,
            batchId: inventoryBatchId,
            movementType: 'PURCHASE_RECEIPT',
            quantityDelta: stockDelta,
            unitCost: inventoryUnitCost,
            referenceType: 'GoodsReceivedNote',
            referenceId: grn.id,
            referenceNumber: grn.grnNumber,
            reason: `GRN ${grn.grnNumber} accepted against ${grn.purchaseOrder.purchaseOrderNumber}`,
            notes: item.remarks,
            performedById: context.userId,
          });

          if (poItem.supplierProductMappingId) {
            await tx.supplierProductMapping.update({
              where: { id: poItem.supplierProductMappingId },
              data: { lastPurchasePrice: item.purchaseUnitCost },
            });
          }

          await tx.purchaseOrderItem.update({
            where: { id: poItem.id },
            data: {
              receivedQuantity: new Prisma.Decimal(
                poItem.receivedQuantity,
              ).plus(acceptedQty),
            },
          });
        }

        await tx.goodsReceivedNoteItem.update({
          where: { id: item.id },
          data: {
            acceptedQuantity: acceptedQty,
            rejectedQuantity: rejectedQty,
            damagedQuantity: damagedQty,
            batchNumber,
            manufactureDate,
            expiryDate,
            rejectionReason,
            inventoryBatchId,
          },
        });
      }

      const nextGrnStatus: GrnStatus = totalAcceptedAcrossGrn.lessThanOrEqualTo(
        0,
      )
        ? 'REJECTED'
        : anyRejectedOrDamaged
          ? 'PARTIALLY_ACCEPTED'
          : 'ACCEPTED';

      await tx.goodsReceivedNote.update({
        where: { id: grn.id },
        data: {
          status: nextGrnStatus,
          idempotencyKey: idemKey,
          inspectedById: grn.inspectedById ?? context.userId,
          acceptedById: nextGrnStatus === 'REJECTED' ? null : context.userId,
          acceptedAt: nextGrnStatus === 'REJECTED' ? null : new Date(),
          ...(nextGrnStatus === 'REJECTED'
            ? {
                rejectedById: context.userId,
                rejectedAt: new Date(),
                rejectionReason: 'All received quantities rejected or damaged',
              }
            : {}),
          ...(dto.remarks !== undefined
            ? { remarks: dto.remarks.trim() || null }
            : {}),
        },
      });

      // Recompute PO received status cleanly from latest PO item totals
      const refreshedPoItems = await tx.purchaseOrderItem.findMany({
        where: { purchaseOrderId: grn.purchaseOrderId },
      });

      const allFullyReceived = refreshedPoItems.every((i) =>
        new Prisma.Decimal(i.receivedQuantity)
          .plus(i.cancelledQuantity)
          .greaterThanOrEqualTo(i.orderedQuantity),
      );
      const anyReceived = refreshedPoItems.some((i) =>
        new Prisma.Decimal(i.receivedQuantity).greaterThan(0),
      );

      if (anyReceived) {
        await tx.purchaseOrder.update({
          where: { id: grn.purchaseOrderId },
          data: {
            status: allFullyReceived ? 'FULLY_RECEIVED' : 'PARTIALLY_RECEIVED',
          },
        });
      }

      return grn.id;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: preCheck.branchId,
      actorUserId: context.userId,
      action: 'GRN_ACCEPTED',
      entityType: 'GoodsReceivedNote',
      entityId: resultId,
      metadata: {
        grnNumber: preCheck.grnNumber,
        idempotencyKey: idemKey,
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return this.getGrnDetails(context, resultId);
  }

  async rejectGrn(
    context: FullTenantContext,
    grnId: string,
    dto: RejectGrnDto,
  ) {
    const grn = await this.prisma.goodsReceivedNote.findFirst({
      where: { id: grnId, organizationId: context.organizationId },
    });
    if (!grn) {
      throw new NotFoundException('Goods Received Note (GRN) not found');
    }
    this.assertBranchPermitted(context, grn.branchId);
    if (grn.status !== 'DRAFT' && grn.status !== 'PENDING_INSPECTION') {
      throw new ConflictException(
        `GRN in status "${grn.status}" cannot be rejected`,
      );
    }

    const updated = await this.prisma.goodsReceivedNote.update({
      where: { id: grn.id },
      data: {
        status: 'REJECTED',
        rejectedById: context.userId,
        rejectedAt: new Date(),
        rejectionReason: dto.reason.trim(),
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: grn.branchId,
      actorUserId: context.userId,
      action: 'GRN_REJECTED',
      entityType: 'GoodsReceivedNote',
      entityId: grn.id,
      metadata: { grnNumber: grn.grnNumber, reason: dto.reason.trim() },
    });

    return updated;
  }
}
