import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LaboratoryOrderStatus, Prisma } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateLaboratoryOrderDto,
  ReceiveLabOrderDto,
  UpdateLabOrderStatusDto,
} from './dto/spectacle-orders.dto';
import { OrderNumberService } from './order-number.service';

@Injectable()
export class LaboratoryOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: OrderNumberService,
    private readonly auditService: AuditService,
  ) {}

  async listLabOrders(
    context: FullTenantContext,
    query: {
      status?: LaboratoryOrderStatus;
      labId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 25)));
    const where: Prisma.LaboratoryOrderWhereInput = {
      organizationId: context.organizationId,
      branchId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.labId ? { labId: query.labId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.laboratoryOrder.findMany({
        where,
        include: {
          laboratory: {
            select: { id: true, laboratoryCode: true, name: true },
          },
          spectacleOrder: {
            select: { id: true, orderNumber: true, status: true },
          },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.laboratoryOrder.count({ where }),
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

  async getLabOrder(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const labOrder = await this.prisma.laboratoryOrder.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
      },
      include: {
        laboratory: true,
        spectacleOrder: {
          select: { id: true, orderNumber: true, status: true },
        },
        items: true,
        history: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!labOrder) {
      throw new NotFoundException('Laboratory order not found');
    }
    return labOrder;
  }

  async createLabOrder(
    context: FullTenantContext,
    dto: CreateLaboratoryOrderDto,
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }

    const [order, lab] = await Promise.all([
      this.prisma.spectacleOrder.findFirst({
        where: {
          id: dto.orderId,
          organizationId: context.organizationId,
          branchId,
          deletedAt: null,
        },
        include: {
          lensConfigurations: true,
          prescriptionSnapshot: true,
          fittingMeasurements: true,
        },
      }),
      this.prisma.opticalLaboratory.findFirst({
        where: {
          id: dto.labId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      }),
    ]);

    if (!order) throw new NotFoundException('Spectacle order not found');
    if (!lab) throw new NotFoundException('Optical laboratory not found');
    if (lab.status !== 'ACTIVE') {
      throw new BadRequestException(
        `Laboratory ${lab.name} is ${lab.status} and cannot receive new orders`,
      );
    }

    const targetLenses = dto.lensConfigurationIds?.length
      ? order.lensConfigurations.filter((l) =>
          dto.lensConfigurationIds!.includes(l.id),
        )
      : order.lensConfigurations;

    if (targetLenses.length === 0) {
      throw new BadRequestException(
        'Spectacle order must have at least one lens configuration before creating a lab order',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const labOrderNumber = await this.numberService.allocateNext(
        context.organizationId,
        `LO:${branchId}`,
        'LO',
        tx,
      );

      const expectedReturnDate = dto.expectedReturnDate
        ? new Date(dto.expectedReturnDate)
        : new Date(
            Date.now() + lab.standardTurnaroundDays * 24 * 60 * 60 * 1000,
          );

      return tx.laboratoryOrder.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          orderId: order.id,
          labId: lab.id,
          labOrderNumber,
          expectedReturnDate,
          purchaseOrderId: dto.purchaseOrderId ?? null,
          status: 'READY_TO_DISPATCH',
          notes: dto.notes ?? null,
          items: {
            create: targetLenses.map((lens) => ({
              organizationId: context.organizationId,
              spectacleOrderItemId: lens.orderItemId,
              lensConfigurationId: lens.id,
              eye: lens.eye,
              lensSpecificationsSnapshot: {
                lensCategory: lens.lensCategory,
                lensDesign: lens.lensDesign,
                lensMaterial: lens.lensMaterial,
                refractiveIndex: lens.refractiveIndex,
                lensBrand: lens.lensBrand,
                lensModel: lens.lensModel,
                coating: lens.coating,
                tint: lens.tint,
                photochromic: lens.photochromic,
                blueFilter: lens.blueFilter,
                polarised: lens.polarised,
              },
              prescriptionSnapshot: order.prescriptionSnapshot
                ? {
                    od: order.prescriptionSnapshot.odSnapshot,
                    os: order.prescriptionSnapshot.osSnapshot,
                  }
                : Prisma.JsonNull,
              fittingMeasurementsSnapshot: order.fittingMeasurements.map(
                (m) => ({
                  eye: m.eye,
                  code: m.measurementCode,
                  value: m.measurementValue,
                  unit: m.unit,
                }),
              ),
              quantity: 1,
              unitCost: lens.purchaseCost,
            })),
          },
          history: {
            create: {
              organizationId: context.organizationId,
              newStatus: 'READY_TO_DISPATCH',
              action: 'CREATED',
              performedById: context.userId,
            },
          },
        },
        include: { items: true, history: true },
      });
    });

    return created;
  }

  async dispatchLabOrder(context: FullTenantContext, id: string) {
    const labOrder = await this.getLabOrder(context, id);
    if (
      [
        'DISPATCHED',
        'ACKNOWLEDGED',
        'PROCESSING',
        'COMPLETED',
        'RECEIVED',
      ].includes(labOrder.status)
    ) {
      throw new ConflictException(
        `Laboratory order ${labOrder.labOrderNumber} has already been dispatched (${labOrder.status})`,
      );
    }
    if (!['DRAFT', 'READY_TO_DISPATCH'].includes(labOrder.status)) {
      throw new BadRequestException(
        `Cannot dispatch lab order in status ${labOrder.status}`,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.laboratoryOrder.update({
        where: { id: labOrder.id },
        data: {
          status: 'DISPATCHED',
          dispatchDate: new Date(),
          dispatchedById: context.userId,
          history: {
            create: {
              organizationId: context.organizationId,
              previousStatus: labOrder.status,
              newStatus: 'DISPATCHED',
              action: 'DISPATCHED',
              performedById: context.userId,
            },
          },
        },
      });
      await tx.spectacleOrder.update({
        where: { id: labOrder.orderId },
        data: { status: 'SENT_TO_LAB', updatedById: context.userId },
      });
      return res;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: labOrder.branchId,
      actorUserId: context.userId,
      action: 'spectacle_orders.lab_order.dispatched',
      entityType: 'LaboratoryOrder',
      entityId: labOrder.id,
      metadata: { labOrderNumber: labOrder.labOrderNumber },
    });

    return updated;
  }

  async updateStatus(
    context: FullTenantContext,
    id: string,
    dto: UpdateLabOrderStatusDto,
  ) {
    const labOrder = await this.getLabOrder(context, id);
    if (['RECEIVED', 'CANCELLED'].includes(labOrder.status)) {
      throw new BadRequestException(
        `Cannot update status from ${labOrder.status}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.laboratoryOrder.update({
        where: { id: labOrder.id },
        data: {
          status: dto.status,
          history: {
            create: {
              organizationId: context.organizationId,
              previousStatus: labOrder.status,
              newStatus: dto.status,
              action: 'STATUS_UPDATED',
              remarks: dto.remarks ?? null,
              performedById: context.userId,
            },
          },
        },
      });
      if (dto.status === 'PROCESSING') {
        await tx.spectacleOrder.update({
          where: { id: labOrder.orderId },
          data: { status: 'LAB_PROCESSING', updatedById: context.userId },
        });
      } else if (dto.status === 'COMPLETED') {
        await tx.spectacleOrder.update({
          where: { id: labOrder.orderId },
          data: { status: 'LAB_COMPLETED', updatedById: context.userId },
        });
      }
      return updated;
    });
  }

  async receiveLabOrder(
    context: FullTenantContext,
    id: string,
    dto: ReceiveLabOrderDto,
  ) {
    const labOrder = await this.getLabOrder(context, id);
    if (labOrder.status === 'RECEIVED') {
      throw new ConflictException(
        `Laboratory order ${labOrder.labOrderNumber} has already been fully received`,
      );
    }
    if (
      ![
        'DISPATCHED',
        'ACKNOWLEDGED',
        'PROCESSING',
        'COMPLETED',
        'PARTIALLY_RECEIVED',
      ].includes(labOrder.status)
    ) {
      throw new BadRequestException(
        `Cannot receive lab order in status ${labOrder.status}`,
      );
    }

    const itemMap = new Map(labOrder.items.map((i) => [i.id, i]));

    return this.prisma.$transaction(async (tx) => {
      for (const line of dto.items) {
        const existingItem = itemMap.get(line.laboratoryOrderItemId);
        if (!existingItem) {
          throw new BadRequestException(
            `Lab order item ${line.laboratoryOrderItemId} not found`,
          );
        }
        const newRec = new Prisma.Decimal(existingItem.receivedQuantity).add(
          line.receivedQuantity,
        );
        const newRej = new Prisma.Decimal(existingItem.rejectedQuantity).add(
          line.rejectedQuantity ?? 0,
        );
        if (newRec.add(newRej).gt(existingItem.quantity)) {
          throw new BadRequestException(
            'Received + rejected quantity exceeds ordered quantity',
          );
        }

        await tx.laboratoryOrderItem.update({
          where: { id: existingItem.id },
          data: {
            receivedQuantity: newRec,
            rejectedQuantity: newRej,
            rejectionReason:
              line.rejectionReason ?? existingItem.rejectionReason,
            status: newRec.add(newRej).eq(existingItem.quantity)
              ? newRej.gt(0) && newRec.eq(0)
                ? 'REJECTED'
                : 'RECEIVED'
              : 'PARTIAL',
          },
        });
      }

      const refreshedItems = await tx.laboratoryOrderItem.findMany({
        where: { laboratoryOrderId: labOrder.id },
      });
      const allSettled = refreshedItems.every((i) =>
        new Prisma.Decimal(i.receivedQuantity)
          .add(i.rejectedQuantity)
          .eq(i.quantity),
      );
      const anyRejectedOnly = refreshedItems.every(
        (i) =>
          new Prisma.Decimal(i.rejectedQuantity).gt(0) &&
          new Prisma.Decimal(i.receivedQuantity).eq(0),
      );
      const newStatus: LaboratoryOrderStatus = anyRejectedOnly
        ? 'REJECTED'
        : allSettled
          ? 'RECEIVED'
          : 'PARTIALLY_RECEIVED';

      const updated = await tx.laboratoryOrder.update({
        where: { id: labOrder.id },
        data: {
          status: newStatus,
          actualReturnDate: allSettled ? new Date() : labOrder.actualReturnDate,
          deliveryReference:
            dto.deliveryReference ?? labOrder.deliveryReference,
          receivedById: context.userId,
          history: {
            create: {
              organizationId: context.organizationId,
              previousStatus: labOrder.status,
              newStatus,
              action: 'RECEIVED',
              performedById: context.userId,
            },
          },
        },
        include: { items: true },
      });

      if (newStatus === 'RECEIVED') {
        await tx.spectacleOrder.update({
          where: { id: labOrder.orderId },
          data: { status: 'RECEIVED_FROM_LAB', updatedById: context.userId },
        });
      }

      return updated;
    });
  }
}
