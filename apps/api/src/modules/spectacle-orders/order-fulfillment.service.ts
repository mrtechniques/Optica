import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import {
  CompleteDeliveryDto,
  CreateQualityInspectionDto,
  CreateRemakeDto,
  OverrideQualityInspectionDto,
  UpdateAssemblyDto,
} from './dto/spectacle-orders.dto';
import { OrderNumberService } from './order-number.service';
import { SpectacleOrdersService } from './spectacle-orders.service';

@Injectable()
export class OrderFulfillmentService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ordersService: SpectacleOrdersService,
    private readonly numberService: OrderNumberService,
    private readonly inventoryMovementService: InventoryMovementService,
    private readonly auditService: AuditService,
  ) {}

  async createInspection(
    context: FullTenantContext,
    orderId: string,
    dto: CreateQualityInspectionDto,
  ) {
    const order = await this.ordersService.getOrder(context, orderId);
    const hasFailedItem = dto.checkItems.some((c) => c.status === 'FAIL');
    const overallStatus =
      hasFailedItem && dto.overallStatus === 'PASSED'
        ? 'FAILED'
        : dto.overallStatus;

    const inspection = await this.prisma.$transaction(async (tx) => {
      const inspectionNumber = await this.numberService.allocateNext(
        context.organizationId,
        `QC:${order.branchId}`,
        'QC',
        tx,
      );

      const created = await tx.spectacleQualityInspection.create({
        data: {
          organizationId: context.organizationId,
          branchId: order.branchId,
          orderId: order.id,
          laboratoryOrderId: dto.laboratoryOrderId ?? null,
          inspectionNumber,
          inspectedById: context.userId,
          overallStatus,
          remarks: dto.remarks ?? null,
          checkItems: {
            create: dto.checkItems.map((c) => ({
              organizationId: context.organizationId,
              checkCode: c.checkCode,
              checkLabel: c.checkLabel,
              expectedValue: c.expectedValue ?? null,
              measuredValue: c.measuredValue ?? null,
              status: c.status,
              remarks: c.remarks ?? null,
            })),
          },
        },
        include: { checkItems: true },
      });

      await tx.spectacleOrder.update({
        where: { id: order.id },
        data: {
          status:
            overallStatus === 'PASSED' || overallStatus === 'CONDITIONAL_PASS'
              ? 'ASSEMBLY'
              : 'QUALITY_CHECK',
          updatedById: context.userId,
        },
      });

      return created;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: order.branchId,
      actorUserId: context.userId,
      action: 'spectacle_orders.quality_inspection.recorded',
      entityType: 'SpectacleQualityInspection',
      entityId: inspection.id,
      metadata: { overallStatus: inspection.overallStatus },
    });

    return inspection;
  }

  async overrideInspection(
    context: FullTenantContext,
    orderId: string,
    inspectionId: string,
    dto: OverrideQualityInspectionDto,
  ) {
    const order = await this.ordersService.getOrder(context, orderId);
    const inspection = await this.prisma.spectacleQualityInspection.findFirst({
      where: {
        id: inspectionId,
        orderId: order.id,
        organizationId: context.organizationId,
      },
    });
    if (!inspection) {
      throw new NotFoundException('Quality inspection not found');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.spectacleQualityInspection.update({
        where: { id: inspection.id },
        data: {
          isOverridden: true,
          overrideReason: dto.reason,
        },
      });
      await tx.spectacleOrder.update({
        where: { id: order.id },
        data: { status: 'ASSEMBLY', updatedById: context.userId },
      });
      return res;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: order.branchId,
      actorUserId: context.userId,
      action: 'spectacle_orders.quality_inspection.overridden',
      entityType: 'SpectacleQualityInspection',
      entityId: inspection.id,
      metadata: { reason: dto.reason },
    });

    return updated;
  }

  async recordAssembly(
    context: FullTenantContext,
    orderId: string,
    dto: UpdateAssemblyDto,
  ) {
    const order = await this.ordersService.getOrder(context, orderId);
    const latestInspection = order.qualityInspections[0];
    if (
      latestInspection &&
      ['FAILED', 'REQUIRES_REWORK'].includes(latestInspection.overallStatus) &&
      !latestInspection.isOverridden
    ) {
      throw new BadRequestException(
        'Cannot complete assembly while latest quality inspection is failed without override',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const assembly = await tx.spectacleAssembly.upsert({
        where: { orderId: order.id },
        create: {
          organizationId: context.organizationId,
          branchId: order.branchId,
          orderId: order.id,
          assembledById: context.userId,
          fittingStatus: dto.fittingStatus,
          adjustmentNotes: dto.adjustmentNotes ?? null,
          finalInspectionNotes: dto.finalInspectionNotes ?? null,
          completedAt: dto.fittingStatus === 'COMPLETED' ? new Date() : null,
        },
        update: {
          assembledById: context.userId,
          fittingStatus: dto.fittingStatus,
          adjustmentNotes: dto.adjustmentNotes ?? null,
          finalInspectionNotes: dto.finalInspectionNotes ?? null,
          completedAt: dto.fittingStatus === 'COMPLETED' ? new Date() : null,
        },
      });

      if (
        dto.fittingStatus === 'COMPLETED' &&
        order.frameSelection &&
        order.frameSelection.isReserved &&
        !order.frameSelection.isConsumed
      ) {
        // Release reservation first, then consume via InventoryMovementService if not already linked to a completed sale
        await tx.$executeRaw`
          UPDATE "branch_inventories"
          SET
            "reserved_quantity" = GREATEST(0, "reserved_quantity" - 1),
            "available_quantity" = "quantity_on_hand" - GREATEST(0, "reserved_quantity" - 1),
            "updated_at" = NOW()
          WHERE "branch_id" = ${order.branchId}::uuid
            AND "variant_id" = ${order.frameSelection.productVariantId}::uuid
        `;
        if (!order.saleId) {
          await this.inventoryMovementService.applyStockMutation(tx, {
            organizationId: context.organizationId,
            branchId: order.branchId,
            variantId: order.frameSelection.productVariantId,
            movementType: 'SALE',
            quantityDelta: new Prisma.Decimal(-1),
            referenceType: 'SPECTACLE_ORDER',
            referenceId: order.id,
            referenceNumber: order.orderNumber,
            reason: `Frame consumed by spectacle order ${order.orderNumber}`,
            performedById: context.userId,
          });
        }
        await tx.spectacleFrameSelection.update({
          where: { id: order.frameSelection.id },
          data: { isReserved: false, isConsumed: true },
        });
      }

      if (dto.fittingStatus === 'COMPLETED') {
        await tx.spectacleOrder.update({
          where: { id: order.id },
          data: {
            status: 'READY_FOR_COLLECTION',
            actualCompletionDate: new Date(),
            updatedById: context.userId,
          },
        });
      }

      return assembly;
    });
  }

  async completeDelivery(
    context: FullTenantContext,
    orderId: string,
    dto: CompleteDeliveryDto,
  ) {
    const order = await this.ordersService.getOrder(context, orderId);
    if (order.status === 'DELIVERED' || order.deliveries.length > 0) {
      throw new ConflictException(
        `Spectacle order ${order.orderNumber} has already been delivered`,
      );
    }

    const latestInspection = order.qualityInspections[0];
    if (
      latestInspection &&
      ['FAILED', 'REQUIRES_REWORK'].includes(latestInspection.overallStatus) &&
      !latestInspection.isOverridden
    ) {
      throw new BadRequestException(
        'Delivery blocked: quality inspection failed and has not been overridden',
      );
    }

    const delivery = await this.prisma.$transaction(async (tx) => {
      const created = await tx.spectacleDelivery.create({
        data: {
          organizationId: context.organizationId,
          branchId: order.branchId,
          orderId: order.id,
          deliveredToCustomerId:
            dto.deliveredToCustomerId ??
            order.wearerCustomerId ??
            order.customerId,
          deliveredToRepresentativeId: dto.deliveredToRepresentativeId ?? null,
          deliveryMethod: dto.deliveryMethod,
          deliveredById: context.userId,
          receivedByName: dto.receivedByName ?? null,
          customerAcknowledgement: dto.customerAcknowledgement ?? true,
          notes: dto.notes ?? null,
          status: 'COMPLETED',
        },
      });

      const startDate = new Date();
      const expiryDate = new Date(
        startDate.getTime() + 365 * 24 * 60 * 60 * 1000,
      );
      await tx.spectacleWarranty.create({
        data: {
          organizationId: context.organizationId,
          orderId: order.id,
          coverageType: 'STANDARD_COATING_AND_FRAME',
          startDate,
          expiryDate,
          terms: '12-month manufacturing defect & coating warranty',
          status: 'ACTIVE',
        },
      });

      await tx.spectacleOrder.update({
        where: { id: order.id },
        data: {
          status: 'DELIVERED',
          deliveryDate: startDate,
          updatedById: context.userId,
        },
      });

      return created;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: order.branchId,
      actorUserId: context.userId,
      action: 'spectacle_orders.delivered',
      entityType: 'SpectacleDelivery',
      entityId: delivery.id,
      metadata: { orderId: order.id, orderNumber: order.orderNumber },
    });

    return delivery;
  }

  async createRemake(
    context: FullTenantContext,
    orderId: string,
    dto: CreateRemakeDto,
  ) {
    const order = await this.ordersService.getOrder(context, orderId);
    return this.prisma.$transaction(async (tx) => {
      const remakeNumber = await this.numberService.allocateNext(
        context.organizationId,
        `RMK:${order.branchId}`,
        'RMK',
        tx,
      );
      const remake = await tx.spectacleRemake.create({
        data: {
          organizationId: context.organizationId,
          orderId: order.id,
          remakeNumber,
          originalLaboratoryOrderId: dto.originalLaboratoryOrderId ?? null,
          remakeReason: dto.remakeReason,
          defectCategory: dto.defectCategory ?? null,
          responsibility: dto.responsibility,
          cost: new Prisma.Decimal(dto.cost ?? 0),
          notes: dto.notes ?? null,
          status: 'REQUESTED',
          createdById: context.userId,
        },
      });
      await tx.spectacleOrder.update({
        where: { id: order.id },
        data: { status: 'REMAKE_REQUESTED', updatedById: context.userId },
      });
      return remake;
    });
  }

  async approveRemake(
    context: FullTenantContext,
    orderId: string,
    remakeId: string,
  ) {
    const order = await this.ordersService.getOrder(context, orderId);
    const remake = await this.prisma.spectacleRemake.findFirst({
      where: {
        id: remakeId,
        orderId: order.id,
        organizationId: context.organizationId,
      },
    });
    if (!remake) {
      throw new NotFoundException('Spectacle remake not found');
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.spectacleRemake.update({
        where: { id: remake.id },
        data: {
          status: 'APPROVED',
          approvedById: context.userId,
        },
      });
      await tx.spectacleOrder.update({
        where: { id: order.id },
        data: { status: 'REMAKE_IN_PROGRESS', updatedById: context.userId },
      });
      return updated;
    });
  }
}
