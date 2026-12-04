import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { isValidFittingHeight, isValidPdValue } from '@optica/validators';
import { Prisma, SpectacleOrderStatus } from '@prisma/client';
import { type FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  AddFittingMeasurementDto,
  AddLensConfigDto,
  CreateSpectacleOrderDto,
  SelectFrameDto,
} from './dto/spectacle-orders.dto';
import { OrderNumberService } from './order-number.service';

@Injectable()
export class SpectacleOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: OrderNumberService,
    private readonly auditService: AuditService,
  ) {}

  private hasPermission(
    context: FullTenantContext,
    permission: string,
  ): boolean {
    return context.isOwner || context.permissions.includes(permission);
  }

  async getDashboardSummary(context: FullTenantContext) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const baseWhere: Prisma.SpectacleOrderWhereInput = {
      organizationId: context.organizationId,
      branchId,
      deletedAt: null,
    };

    const [
      activeOrders,
      awaitingMeasurements,
      readyForLab,
      inLab,
      qualityCheck,
      readyForCollection,
      delivered,
      remakeCases,
    ] = await Promise.all([
      this.prisma.spectacleOrder.count({
        where: {
          ...baseWhere,
          status: { notIn: ['DELIVERED', 'CANCELLED', 'CLOSED'] },
        },
      }),
      this.prisma.spectacleOrder.count({
        where: { ...baseWhere, status: 'MEASUREMENTS_PENDING' },
      }),
      this.prisma.spectacleOrder.count({
        where: { ...baseWhere, status: 'READY_FOR_LAB' },
      }),
      this.prisma.spectacleOrder.count({
        where: {
          ...baseWhere,
          status: { in: ['SENT_TO_LAB', 'LAB_PROCESSING'] },
        },
      }),
      this.prisma.spectacleOrder.count({
        where: {
          ...baseWhere,
          status: { in: ['RECEIVED_FROM_LAB', 'QUALITY_CHECK'] },
        },
      }),
      this.prisma.spectacleOrder.count({
        where: { ...baseWhere, status: 'READY_FOR_COLLECTION' },
      }),
      this.prisma.spectacleOrder.count({
        where: { ...baseWhere, status: 'DELIVERED' },
      }),
      this.prisma.spectacleRemake.count({
        where: { organizationId: context.organizationId },
      }),
    ]);

    return {
      activeOrders,
      awaitingMeasurements,
      readyForLab,
      inLab,
      qualityCheck,
      readyForCollection,
      delivered,
      remakeCases,
    };
  }

  async listOrders(
    context: FullTenantContext,
    query: {
      status?: SpectacleOrderStatus;
      search?: string;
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
    const where: Prisma.SpectacleOrderWhereInput = {
      organizationId: context.organizationId,
      branchId,
      deletedAt: null,
      ...(query.status ? { status: query.status } : {}),
    };
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { orderNumber: { contains: s, mode: 'insensitive' } },
        { customer: { displayName: { contains: s, mode: 'insensitive' } } },
        {
          wearerCustomer: { displayName: { contains: s, mode: 'insensitive' } },
        },
        { patient: { patientNumber: { contains: s, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.spectacleOrder.findMany({
        where,
        include: {
          customer: {
            select: { id: true, displayName: true, customerNumber: true },
          },
          wearerCustomer: { select: { id: true, displayName: true } },
          patient: {
            select: {
              id: true,
              patientNumber: true,
              firstName: true,
              lastName: true,
            },
          },
          sale: { select: { id: true, saleNumber: true, paymentStatus: true } },
        },
        orderBy: { orderDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.spectacleOrder.count({ where }),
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

  async getOrder(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const order = await this.prisma.spectacleOrder.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
        deletedAt: null,
      },
      include: {
        customer: {
          select: {
            id: true,
            displayName: true,
            customerNumber: true,
            primaryPhone: true,
          },
        },
        payerCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        orderingCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        wearerCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        patient: {
          select: {
            id: true,
            patientNumber: true,
            firstName: true,
            lastName: true,
          },
        },
        sale: {
          select: {
            id: true,
            saleNumber: true,
            paymentStatus: true,
            paidAmount: true,
            balanceDue: true,
            grandTotal: true,
          },
        },
        items: true,
        frameSelection: true,
        lensConfigurations: {
          include: {
            laboratory: {
              select: { id: true, laboratoryCode: true, name: true },
            },
          },
        },
        prescriptionSnapshot: true,
        fittingMeasurements: { orderBy: { recordedAt: 'desc' } },
        laboratoryOrders: {
          include: {
            laboratory: {
              select: { id: true, laboratoryCode: true, name: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        },
        qualityInspections: {
          include: { checkItems: true },
          orderBy: { inspectionDate: 'desc' },
        },
        assembly: true,
        deliveries: { orderBy: { deliveryDate: 'desc' } },
        remakes: { orderBy: { createdAt: 'desc' } },
        warranties: true,
      },
    });
    if (!order) {
      throw new NotFoundException('Spectacle order not found');
    }

    const canViewRx =
      this.hasPermission(
        context,
        OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW_PRESCRIPTION,
      ) ||
      this.hasPermission(
        context,
        OPTICA_PERMISSIONS.CLINIC_VIEW_PATIENT_CLINICAL,
      );

    if (!canViewRx) {
      return { ...order, prescriptionSnapshot: null };
    }
    return order;
  }

  async createOrder(context: FullTenantContext, dto: CreateSpectacleOrderDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }

    let rxSnapshotData: Record<string, unknown> | null = null;
    if (dto.prescriptionId) {
      const rx = await this.prisma.prescription.findFirst({
        where: {
          id: dto.prescriptionId,
          organizationId: context.organizationId,
        },
        include: {
          items: true,
          prescribingClinician: { select: { firstName: true, lastName: true } },
        },
      });
      if (!rx) throw new NotFoundException('Prescription not found');
      if (dto.patientId && rx.patientId !== dto.patientId) {
        throw new BadRequestException(
          'Prescription does not belong to selected patient',
        );
      }
      const od = rx.items.find((i) => i.eye === 'OD');
      const os = rx.items.find((i) => i.eye === 'OS');
      rxSnapshotData = {
        patientId: rx.patientId,
        prescriptionId: rx.id,
        sourceType: rx.prescriptionType,
        sourceVerificationStatus: rx.status,
        prescribingClinicianName: rx.prescribingClinician
          ? `${rx.prescribingClinician.firstName} ${rx.prescribingClinician.lastName}`
          : null,
        prescriptionIssuedDate: rx.issuedDate,
        prescriptionExpiryDate: rx.expiryDate,
        odSnapshot: od ?? null,
        osSnapshot: os ?? null,
      };
    } else if (dto.externalPrescriptionId) {
      const ext = await this.prisma.externalPrescription.findFirst({
        where: {
          id: dto.externalPrescriptionId,
          organizationId: context.organizationId,
        },
      });
      if (!ext) throw new NotFoundException('External prescription not found');
      const m = (ext.measurements ?? {}) as Record<string, unknown>;
      rxSnapshotData = {
        patientId: ext.patientId,
        externalPrescriptionId: ext.id,
        sourceType: 'EXTERNAL',
        sourceVerificationStatus: ext.verificationStatus,
        externalPrescriberName: ext.externalPrescriberName,
        prescriptionIssuedDate: ext.prescriptionDate,
        prescriptionExpiryDate: ext.expiryDate,
        odSnapshot: m.OD ?? null,
        osSnapshot: m.OS ?? null,
      };
    }

    const order = await this.prisma.$transaction(async (tx) => {
      const orderNumber = await this.numberService.allocateNext(
        context.organizationId,
        `ORD:${branchId}`,
        'ORD',
        tx,
      );
      return tx.spectacleOrder.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          orderNumber,
          saleId: dto.saleId ?? null,
          invoiceId: dto.invoiceId ?? null,
          customerId: dto.customerId ?? null,
          payerCustomerId: dto.payerCustomerId ?? null,
          orderingCustomerId: dto.orderingCustomerId ?? null,
          wearerCustomerId: dto.wearerCustomerId ?? null,
          patientId:
            dto.patientId ??
            (rxSnapshotData?.patientId as string | undefined) ??
            null,
          prescriptionId: dto.prescriptionId ?? null,
          externalPrescriptionId: dto.externalPrescriptionId ?? null,
          orderType: dto.orderType ?? 'FULL_SPECTACLE',
          orderSource: dto.orderSource ?? 'IN_HOUSE_PRESCRIPTION',
          status: 'DRAFT',
          priority: dto.priority ?? 'NORMAL',
          expectedCompletionDate: dto.expectedCompletionDate
            ? new Date(dto.expectedCompletionDate)
            : null,
          notes: dto.notes ?? null,
          internalNotes: dto.internalNotes ?? null,
          createdById: context.userId,
          updatedById: context.userId,
          ...(rxSnapshotData
            ? {
                prescriptionSnapshot: {
                  create: {
                    organizationId: context.organizationId,
                    patientId: (rxSnapshotData.patientId as string) ?? null,
                    prescriptionId:
                      (rxSnapshotData.prescriptionId as string) ?? null,
                    externalPrescriptionId:
                      (rxSnapshotData.externalPrescriptionId as string) ?? null,
                    sourceType: String(rxSnapshotData.sourceType),
                    sourceVerificationStatus:
                      (rxSnapshotData.sourceVerificationStatus as string) ??
                      null,
                    prescribingClinicianName:
                      (rxSnapshotData.prescribingClinicianName as string) ??
                      null,
                    externalPrescriberName:
                      (rxSnapshotData.externalPrescriberName as string) ?? null,
                    prescriptionIssuedDate:
                      (rxSnapshotData.prescriptionIssuedDate as Date) ?? null,
                    prescriptionExpiryDate:
                      (rxSnapshotData.prescriptionExpiryDate as Date) ?? null,
                    odSnapshot:
                      (rxSnapshotData.odSnapshot as Prisma.InputJsonValue) ??
                      Prisma.JsonNull,
                    osSnapshot:
                      (rxSnapshotData.osSnapshot as Prisma.InputJsonValue) ??
                      Prisma.JsonNull,
                  },
                },
              }
            : {}),
        },
        include: { prescriptionSnapshot: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'spectacle_orders.created',
      entityType: 'SpectacleOrder',
      entityId: order.id,
      metadata: { orderNumber: order.orderNumber },
    });

    return order;
  }

  async confirmOrder(context: FullTenantContext, id: string) {
    const order = await this.getOrder(context, id);
    if (order.status !== 'DRAFT') {
      throw new BadRequestException(
        `Cannot confirm order in status ${order.status}`,
      );
    }
    return this.prisma.spectacleOrder.update({
      where: { id },
      data: { status: 'CONFIRMED', updatedById: context.userId },
    });
  }

  async holdOrder(context: FullTenantContext, id: string) {
    const order = await this.getOrder(context, id);
    if (['DELIVERED', 'CANCELLED', 'CLOSED'].includes(order.status)) {
      throw new BadRequestException(
        `Cannot hold order in status ${order.status}`,
      );
    }
    return this.prisma.spectacleOrder.update({
      where: { id },
      data: { status: 'ON_HOLD', updatedById: context.userId },
    });
  }

  async resumeOrder(context: FullTenantContext, id: string) {
    const order = await this.getOrder(context, id);
    if (order.status !== 'ON_HOLD') {
      throw new BadRequestException('Order is not ON_HOLD');
    }
    return this.prisma.spectacleOrder.update({
      where: { id },
      data: { status: 'CONFIRMED', updatedById: context.userId },
    });
  }

  async cancelOrder(context: FullTenantContext, id: string) {
    const order = await this.getOrder(context, id);
    if (['DELIVERED', 'CANCELLED', 'CLOSED'].includes(order.status)) {
      throw new BadRequestException(
        `Cannot cancel order in status ${order.status}`,
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (
        order.frameSelection &&
        order.frameSelection.isReserved &&
        !order.frameSelection.isConsumed
      ) {
        await tx.$executeRaw`
          UPDATE "branch_inventories"
          SET
            "reserved_quantity" = GREATEST(0, "reserved_quantity" - 1),
            "available_quantity" = "quantity_on_hand" - GREATEST(0, "reserved_quantity" - 1),
            "updated_at" = NOW()
          WHERE "branch_id" = ${order.branchId}::uuid
            AND "variant_id" = ${order.frameSelection.productVariantId}::uuid
        `;
        await tx.spectacleFrameSelection.update({
          where: { id: order.frameSelection.id },
          data: { isReserved: false },
        });
      }

      return tx.spectacleOrder.update({
        where: { id: order.id },
        data: { status: 'CANCELLED', updatedById: context.userId },
      });
    });
  }

  async selectFrame(
    context: FullTenantContext,
    orderId: string,
    dto: SelectFrameDto,
  ) {
    const order = await this.getOrder(context, orderId);
    if (['DELIVERED', 'CANCELLED', 'CLOSED'].includes(order.status)) {
      throw new BadRequestException('Cannot modify frame on closed order');
    }

    const variant = await this.prisma.productVariant.findFirst({
      where: {
        id: dto.productVariantId,
        productId: dto.productId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: { product: { include: { brand: true } } },
    });
    if (!variant) {
      throw new NotFoundException('Frame product variant not found');
    }

    return this.prisma.$transaction(async (tx) => {
      if (order.frameSelection?.isReserved) {
        await tx.$executeRaw`
          UPDATE "branch_inventories"
          SET
            "reserved_quantity" = GREATEST(0, "reserved_quantity" - 1),
            "available_quantity" = "quantity_on_hand" - GREATEST(0, "reserved_quantity" - 1),
            "updated_at" = NOW()
          WHERE "branch_id" = ${order.branchId}::uuid
            AND "variant_id" = ${order.frameSelection.productVariantId}::uuid
        `;
      }

      let isReserved = false;
      if (dto.reserveStock !== false) {
        const rows = await tx.$queryRaw<
          Array<{ available_quantity: Prisma.Decimal }>
        >`
          SELECT "available_quantity"
          FROM "branch_inventories"
          WHERE "branch_id" = ${order.branchId}::uuid
            AND "variant_id" = ${dto.productVariantId}::uuid
          FOR UPDATE
        `;
        const available = rows[0]?.available_quantity ?? new Prisma.Decimal(0);
        if (new Prisma.Decimal(available).lt(1)) {
          throw new ConflictException(
            `Insufficient branch stock to reserve frame ${variant.sku}`,
          );
        }
        await tx.$executeRaw`
          UPDATE "branch_inventories"
          SET
            "reserved_quantity" = "reserved_quantity" + 1,
            "available_quantity" = "quantity_on_hand" - ("reserved_quantity" + 1),
            "updated_at" = NOW()
          WHERE "branch_id" = ${order.branchId}::uuid
            AND "variant_id" = ${dto.productVariantId}::uuid
        `;
        isReserved = true;
      }

      const selection = await tx.spectacleFrameSelection.upsert({
        where: { orderId: order.id },
        create: {
          organizationId: context.organizationId,
          orderId: order.id,
          productId: dto.productId,
          productVariantId: dto.productVariantId,
          frameBrandSnapshot: variant.product.brand?.name ?? null,
          modelSnapshot: `${variant.product.name} (${variant.variantName})`,
          isReserved,
          selectedById: context.userId,
          notes: dto.notes ?? null,
        },
        update: {
          productId: dto.productId,
          productVariantId: dto.productVariantId,
          frameBrandSnapshot: variant.product.brand?.name ?? null,
          modelSnapshot: `${variant.product.name} (${variant.variantName})`,
          isReserved,
          selectedById: context.userId,
          notes: dto.notes ?? null,
        },
      });

      await tx.spectacleOrder.update({
        where: { id: order.id },
        data: {
          status: isReserved ? 'FRAME_RESERVED' : order.status,
          updatedById: context.userId,
        },
      });

      return selection;
    });
  }

  async addLensConfiguration(
    context: FullTenantContext,
    orderId: string,
    dto: AddLensConfigDto,
  ) {
    const order = await this.getOrder(context, orderId);
    if (['DELIVERED', 'CANCELLED', 'CLOSED'].includes(order.status)) {
      throw new BadRequestException('Cannot modify lenses on closed order');
    }
    if (dto.labId) {
      const lab = await this.prisma.opticalLaboratory.findFirst({
        where: {
          id: dto.labId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
      });
      if (!lab) throw new NotFoundException('Laboratory not found');
    }

    return this.prisma.lensConfiguration.create({
      data: {
        organizationId: context.organizationId,
        orderId: order.id,
        eye: dto.eye,
        lensCategory: dto.lensCategory,
        lensDesign: dto.lensDesign ?? null,
        lensMaterial: dto.lensMaterial ?? null,
        refractiveIndex: dto.refractiveIndex ?? null,
        lensBrand: dto.lensBrand ?? null,
        lensModel: dto.lensModel ?? null,
        coating: dto.coating ?? null,
        tint: dto.tint ?? null,
        photochromic: Boolean(dto.photochromic),
        blueFilter: Boolean(dto.blueFilter),
        polarised: Boolean(dto.polarised),
        labId: dto.labId ?? null,
        purchaseCost: new Prisma.Decimal(dto.purchaseCost ?? 0),
        sellingPrice: new Prisma.Decimal(dto.sellingPrice ?? 0),
        notes: dto.notes ?? null,
      },
    });
  }

  async addMeasurement(
    context: FullTenantContext,
    orderId: string,
    dto: AddFittingMeasurementDto,
  ) {
    const order = await this.getOrder(context, orderId);
    const code = dto.measurementCode.toUpperCase();
    const numericVal = Number(dto.measurementValue);

    if (
      code.includes('PD') &&
      (!Number.isFinite(numericVal) || !isValidPdValue(numericVal))
    ) {
      throw new BadRequestException(
        'PD measurement must be between 20 and 85 mm',
      );
    }
    if (
      code.includes('FITTING_HEIGHT') &&
      (!Number.isFinite(numericVal) || !isValidFittingHeight(numericVal))
    ) {
      throw new BadRequestException(
        'Fitting height must be between 8 and 45 mm',
      );
    }

    const prevCount = await this.prisma.spectacleFittingMeasurement.count({
      where: {
        orderId: order.id,
        measurementCode: dto.measurementCode,
        eye: dto.eye ?? null,
      },
    });

    return this.prisma.spectacleFittingMeasurement.create({
      data: {
        organizationId: context.organizationId,
        orderId: order.id,
        eye: dto.eye ?? null,
        measurementCode: dto.measurementCode,
        measurementValue: dto.measurementValue,
        unit: dto.unit ?? 'mm',
        measurementMethod: dto.measurementMethod ?? null,
        version: prevCount + 1,
        recordedById: context.userId,
        notes: dto.notes ?? null,
      },
    });
  }

  async listMeasurements(context: FullTenantContext, orderId: string) {
    await this.getOrder(context, orderId);
    return this.prisma.spectacleFittingMeasurement.findMany({
      where: { organizationId: context.organizationId, orderId },
      orderBy: [{ measurementCode: 'asc' }, { version: 'desc' }],
    });
  }
}
