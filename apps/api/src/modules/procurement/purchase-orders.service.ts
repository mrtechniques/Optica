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
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  PurchaseOrderItemInputDto,
  UpdatePurchaseOrderDto,
} from './dto/procurement.dto';

const DEC_ZERO = new Prisma.Decimal('0.00');
const DEC_HUNDRED = new Prisma.Decimal('100');

@Injectable()
export class PurchaseOrdersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sequenceService: CatalogSequenceService,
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
      throw new ForbiddenException('Access to target branch is denied');
    }
  }

  private toDec(
    val: string | undefined,
    fieldName: string,
    defaultValue?: Prisma.Decimal,
  ): Prisma.Decimal {
    if (val === undefined || val === '') {
      if (defaultValue !== undefined) return defaultValue;
      throw new BadRequestException(`${fieldName} is required`);
    }
    const dec = new Prisma.Decimal(val);
    if (dec.isNegative()) {
      throw new BadRequestException(`${fieldName} cannot be negative`);
    }
    return dec;
  }

  private async prepareLineItems(
    organizationId: string,
    supplierId: string,
    inputs: PurchaseOrderItemInputDto[],
  ) {
    if (!inputs || inputs.length === 0) {
      throw new BadRequestException(
        'Purchase order must include at least one item',
      );
    }

    const variantIds = inputs.map((i) => i.productVariantId);
    const variants = await this.prisma.productVariant.findMany({
      where: {
        id: { in: variantIds },
        organizationId,
        deletedAt: null,
      },
      include: {
        product: {
          select: {
            id: true,
            name: true,
            inventoryUnit: true,
            hsnCode: true,
            gstRate: true,
          },
        },
      },
    });
    const variantById = new Map(variants.map((v) => [v.id, v]));

    const mappingIds = inputs
      .map((i) => i.supplierProductMappingId)
      .filter((id): id is string => Boolean(id));
    const mappings =
      mappingIds.length > 0
        ? await this.prisma.supplierProductMapping.findMany({
            where: {
              id: { in: mappingIds },
              organizationId,
              supplierId,
            },
          })
        : [];
    const mappingById = new Map(mappings.map((m) => [m.id, m]));

    let subtotal = DEC_ZERO;
    let totalDiscount = DEC_ZERO;
    let totalTaxable = DEC_ZERO;
    let totalTax = DEC_ZERO;
    let totalCgst = DEC_ZERO;
    let totalSgst = DEC_ZERO;
    let totalIgst = DEC_ZERO;

    const prepared = inputs.map((item) => {
      const variant = variantById.get(item.productVariantId);
      if (!variant || variant.productId !== item.productId) {
        throw new NotFoundException(
          `Product variant ${item.productVariantId} not found for product ${item.productId} in organization`,
        );
      }

      const mapping = item.supplierProductMappingId
        ? mappingById.get(item.supplierProductMappingId)
        : undefined;
      if (item.supplierProductMappingId && !mapping) {
        throw new NotFoundException(
          `Supplier product mapping ${item.supplierProductMappingId} not found for supplier`,
        );
      }

      const orderedQuantity = this.toDec(
        item.orderedQuantity,
        'orderedQuantity',
      );
      if (orderedQuantity.lessThanOrEqualTo(0)) {
        throw new BadRequestException(
          'orderedQuantity must be greater than zero',
        );
      }

      const unit =
        item.unit ?? mapping?.purchaseUnit ?? variant.product.inventoryUnit;
      let conversionFactor: Prisma.Decimal;
      if (unit !== variant.product.inventoryUnit) {
        const rawFactor =
          item.unitConversionFactor ?? mapping?.unitConversionFactor.toString();
        if (!rawFactor) {
          throw new BadRequestException(
            `unitConversionFactor is required when PO unit (${unit}) differs from inventory unit (${variant.product.inventoryUnit})`,
          );
        }
        conversionFactor = this.toDec(rawFactor, 'unitConversionFactor');
        if (conversionFactor.lessThanOrEqualTo(0)) {
          throw new BadRequestException(
            'unitConversionFactor must be greater than zero',
          );
        }
      } else {
        conversionFactor = this.toDec(
          item.unitConversionFactor,
          'unitConversionFactor',
          new Prisma.Decimal('1'),
        );
        if (conversionFactor.lessThanOrEqualTo(0)) {
          throw new BadRequestException(
            'unitConversionFactor must be greater than zero',
          );
        }
      }

      const unitPrice = this.toDec(item.unitPrice, 'unitPrice');
      const discountPct = this.toDec(
        item.discountPercentage,
        'discountPercentage',
        DEC_ZERO,
      );
      if (discountPct.greaterThan(100)) {
        throw new BadRequestException('discountPercentage cannot exceed 100');
      }

      const gross = orderedQuantity
        .mul(unitPrice)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const discountAmount = gross
        .mul(discountPct)
        .div(DEC_HUNDRED)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const taxableAmount = gross.minus(discountAmount);

      const taxRate = this.toDec(item.taxRate, 'taxRate', DEC_ZERO);
      if (taxRate.greaterThan(100)) {
        throw new BadRequestException('taxRate cannot exceed 100');
      }

      const cgstAmount = this.toDec(item.cgstAmount, 'cgstAmount', DEC_ZERO);
      const sgstAmount = this.toDec(item.sgstAmount, 'sgstAmount', DEC_ZERO);
      const igstAmount = this.toDec(item.igstAmount, 'igstAmount', DEC_ZERO);
      const splitTaxSum = cgstAmount.plus(sgstAmount).plus(igstAmount);

      const taxAmount = splitTaxSum.greaterThan(0)
        ? splitTaxSum.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
        : taxableAmount
            .mul(taxRate)
            .div(DEC_HUNDRED)
            .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      const lineTotal = taxableAmount
        .plus(taxAmount)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      subtotal = subtotal.plus(gross);
      totalDiscount = totalDiscount.plus(discountAmount);
      totalTaxable = totalTaxable.plus(taxableAmount);
      totalTax = totalTax.plus(taxAmount);
      totalCgst = totalCgst.plus(cgstAmount);
      totalSgst = totalSgst.plus(sgstAmount);
      totalIgst = totalIgst.plus(igstAmount);

      return {
        organizationId,
        productId: variant.productId,
        productVariantId: variant.id,
        supplierProductMappingId: mapping?.id ?? null,
        description:
          item.description?.trim() ||
          `${variant.product.name} - ${variant.variantName}`,
        hsnCode: item.hsnCode?.trim() || variant.product.hsnCode || null,
        orderedQuantity,
        unit,
        unitConversionFactor: conversionFactor,
        unitPrice,
        discountPercentage: discountPct,
        discountAmount,
        taxableAmount,
        taxRate,
        taxAmount,
        cgstAmount,
        sgstAmount,
        igstAmount,
        lineTotal,
        expectedDeliveryDate: item.expectedDeliveryDate
          ? new Date(item.expectedDeliveryDate)
          : null,
        notes: item.notes?.trim() || null,
      };
    });

    return {
      prepared,
      subtotal,
      discountAmount: totalDiscount,
      taxableAmount: totalTaxable,
      taxAmount: totalTax,
      cgstAmount: totalCgst,
      sgstAmount: totalSgst,
      igstAmount: totalIgst,
    };
  }

  async getProcurementDashboard(context: FullTenantContext, branchId?: string) {
    const scopedBranches = this.resolveBranchScope(context, branchId);
    const branchFilter = scopedBranches
      ? { branchId: { in: scopedBranches } }
      : {};

    const [
      activeSuppliersCount,
      pendingApprovalPos,
      approvedPos,
      partiallyReceivedPos,
      pendingInvoicesCount,
      recentGrns,
      recentOrders,
    ] = await Promise.all([
      this.prisma.supplier.count({
        where: {
          organizationId: context.organizationId,
          status: 'ACTIVE',
          deletedAt: null,
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          organizationId: context.organizationId,
          status: 'PENDING_APPROVAL',
          deletedAt: null,
          ...branchFilter,
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          organizationId: context.organizationId,
          status: 'APPROVED',
          deletedAt: null,
          ...branchFilter,
        },
      }),
      this.prisma.purchaseOrder.count({
        where: {
          organizationId: context.organizationId,
          status: 'PARTIALLY_RECEIVED',
          deletedAt: null,
          ...branchFilter,
        },
      }),
      this.prisma.supplierInvoice.count({
        where: {
          organizationId: context.organizationId,
          status: { in: ['RECORDED', 'DISPUTED'] },
          ...branchFilter,
        },
      }),
      this.prisma.goodsReceivedNote.findMany({
        where: { organizationId: context.organizationId, ...branchFilter },
        orderBy: { createdAt: 'desc' },
        take: 6,
        include: {
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          branch: { select: { id: true, code: true, name: true } },
          purchaseOrder: { select: { id: true, purchaseOrderNumber: true } },
        },
      }),
      this.prisma.purchaseOrder.findMany({
        where: {
          organizationId: context.organizationId,
          deletedAt: null,
          ...branchFilter,
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
        include: {
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          branch: { select: { id: true, code: true, name: true } },
        },
      }),
    ]);

    return {
      activeSuppliersCount,
      pendingApprovalPos,
      approvedPosAwaitingDelivery: approvedPos,
      partiallyReceivedPos,
      pendingSupplierInvoicesCount: pendingInvoicesCount,
      recentGrns,
      recentOrders,
    };
  }

  async listPurchaseOrders(
    context: FullTenantContext,
    query: ListPurchaseOrdersQueryDto,
  ) {
    const scopedBranches = this.resolveBranchScope(context, query.branchId);
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const rawQ = query.q?.trim();

    const where: Prisma.PurchaseOrderWhereInput = {
      organizationId: context.organizationId,
      deletedAt: null,
      ...(scopedBranches ? { branchId: { in: scopedBranches } } : {}),
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(rawQ
        ? {
            OR: [
              { purchaseOrderNumber: { contains: rawQ, mode: 'insensitive' } },
              {
                supplier: {
                  supplierName: { contains: rawQ, mode: 'insensitive' },
                },
              },
            ],
          }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.purchaseOrder.count({ where }),
      this.prisma.purchaseOrder.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          _count: { select: { items: true, goodsReceivedNotes: true } },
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

  async getPurchaseOrderDetails(
    context: FullTenantContext,
    purchaseOrderId: string,
  ) {
    const po = await this.prisma.purchaseOrder.findFirst({
      where: {
        id: purchaseOrderId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: {
        branch: {
          select: { id: true, code: true, name: true, isActive: true },
        },
        supplier: true,
        requestedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        approvedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        rejectedBy: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        items: {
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
              },
            },
            productVariant: {
              select: { id: true, sku: true, barcode: true, variantName: true },
            },
            supplierProductMapping: true,
          },
        },
        approvalHistory: {
          orderBy: { createdAt: 'asc' },
          include: {
            performedBy: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                email: true,
              },
            },
          },
        },
        goodsReceivedNotes: {
          orderBy: { createdAt: 'desc' },
        },
        supplierInvoices: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!po) {
      throw new NotFoundException('Purchase order not found');
    }

    this.assertBranchPermitted(context, po.branchId);
    return po;
  }

  async createPurchaseOrder(
    context: FullTenantContext,
    dto: CreatePurchaseOrderDto,
    meta?: { ipAddress?: string; requestId?: string },
  ) {
    const branchId = dto.branchId ?? context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('branchId or X-Branch-Id is required');
    }
    this.assertBranchPermitted(context, branchId);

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
      throw new BadRequestException('Target branch is invalid or inactive');
    }
    if (!supplier) {
      throw new NotFoundException('Supplier not found in organization');
    }
    if (supplier.status !== 'ACTIVE') {
      throw new BadRequestException(
        `Cannot create purchase order for supplier with status "${supplier.status}"`,
      );
    }

    const totals = await this.prepareLineItems(
      context.organizationId,
      supplier.id,
      dto.items,
    );
    const shippingCharges = this.toDec(
      dto.shippingCharges,
      'shippingCharges',
      DEC_ZERO,
    );
    const otherCharges = this.toDec(dto.otherCharges, 'otherCharges', DEC_ZERO);
    const grandTotal = totals.taxableAmount
      .plus(totals.taxAmount)
      .plus(shippingCharges)
      .plus(otherCharges)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const created = await this.prisma.$transaction(async (tx) => {
      const poNumber = await this.sequenceService.allocateNext(
        context.organizationId,
        'PURCHASE_ORDER',
        'PO',
        tx,
      );

      return tx.purchaseOrder.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          supplierId: supplier.id,
          purchaseOrderNumber: poNumber,
          orderDate: dto.orderDate ? new Date(dto.orderDate) : new Date(),
          expectedDeliveryDate: dto.expectedDeliveryDate
            ? new Date(dto.expectedDeliveryDate)
            : null,
          status: 'DRAFT',
          currency: dto.currency?.trim().toUpperCase() || 'INR',
          subtotal: totals.subtotal,
          discountAmount: totals.discountAmount,
          taxableAmount: totals.taxableAmount,
          taxAmount: totals.taxAmount,
          cgstAmount: totals.cgstAmount,
          sgstAmount: totals.sgstAmount,
          igstAmount: totals.igstAmount,
          shippingCharges,
          otherCharges,
          grandTotal,
          notes: dto.notes?.trim() || null,
          internalNotes: dto.internalNotes?.trim() || null,
          paymentTerms:
            dto.paymentTerms?.trim() || `${supplier.paymentTermsDays} days`,
          deliveryAddress: dto.deliveryAddress?.trim() || null,
          billingAddress: dto.billingAddress?.trim() || null,
          requestedById: context.userId,
          items: { create: totals.prepared },
        },
        include: {
          branch: { select: { id: true, code: true, name: true } },
          supplier: {
            select: { id: true, supplierCode: true, supplierName: true },
          },
          items: true,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'PURCHASE_ORDER_CREATED',
      entityType: 'PurchaseOrder',
      entityId: created.id,
      metadata: {
        purchaseOrderNumber: created.purchaseOrderNumber,
        supplierId: supplier.id,
        grandTotal: grandTotal.toFixed(2),
      },
      ipAddress: meta?.ipAddress,
      requestId: meta?.requestId,
    });

    return created;
  }

  async updatePurchaseOrder(
    context: FullTenantContext,
    purchaseOrderId: string,
    dto: UpdatePurchaseOrderDto,
  ) {
    const existing = await this.prisma.purchaseOrder.findFirst({
      where: {
        id: purchaseOrderId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      include: { items: true },
    });
    if (!existing) {
      throw new NotFoundException('Purchase order not found');
    }
    this.assertBranchPermitted(context, existing.branchId);

    if (existing.status !== 'DRAFT') {
      throw new ConflictException(
        `Purchase order in status "${existing.status}" cannot be edited directly; reopen or revise first`,
      );
    }

    const shippingCharges =
      dto.shippingCharges !== undefined
        ? this.toDec(dto.shippingCharges, 'shippingCharges')
        : new Prisma.Decimal(existing.shippingCharges);
    const otherCharges =
      dto.otherCharges !== undefined
        ? this.toDec(dto.otherCharges, 'otherCharges')
        : new Prisma.Decimal(existing.otherCharges);

    if (dto.items) {
      const totals = await this.prepareLineItems(
        context.organizationId,
        existing.supplierId,
        dto.items,
      );
      const grandTotal = totals.taxableAmount
        .plus(totals.taxAmount)
        .plus(shippingCharges)
        .plus(otherCharges)
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

      return this.prisma.$transaction(async (tx) => {
        await tx.purchaseOrderItem.deleteMany({
          where: { purchaseOrderId: existing.id },
        });
        return tx.purchaseOrder.update({
          where: { id: existing.id },
          data: {
            ...(dto.expectedDeliveryDate !== undefined
              ? {
                  expectedDeliveryDate: dto.expectedDeliveryDate
                    ? new Date(dto.expectedDeliveryDate)
                    : null,
                }
              : {}),
            ...(dto.notes !== undefined
              ? { notes: dto.notes?.trim() || null }
              : {}),
            ...(dto.internalNotes !== undefined
              ? { internalNotes: dto.internalNotes?.trim() || null }
              : {}),
            ...(dto.paymentTerms !== undefined
              ? { paymentTerms: dto.paymentTerms?.trim() || null }
              : {}),
            ...(dto.deliveryAddress !== undefined
              ? { deliveryAddress: dto.deliveryAddress?.trim() || null }
              : {}),
            ...(dto.billingAddress !== undefined
              ? { billingAddress: dto.billingAddress?.trim() || null }
              : {}),
            subtotal: totals.subtotal,
            discountAmount: totals.discountAmount,
            taxableAmount: totals.taxableAmount,
            taxAmount: totals.taxAmount,
            cgstAmount: totals.cgstAmount,
            sgstAmount: totals.sgstAmount,
            igstAmount: totals.igstAmount,
            shippingCharges,
            otherCharges,
            grandTotal,
            items: { create: totals.prepared },
          },
          include: { items: true },
        });
      });
    }

    const grandTotal = new Prisma.Decimal(existing.taxableAmount)
      .plus(existing.taxAmount)
      .plus(shippingCharges)
      .plus(otherCharges)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    return this.prisma.purchaseOrder.update({
      where: { id: existing.id },
      data: {
        ...(dto.expectedDeliveryDate !== undefined
          ? {
              expectedDeliveryDate: dto.expectedDeliveryDate
                ? new Date(dto.expectedDeliveryDate)
                : null,
            }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
        ...(dto.internalNotes !== undefined
          ? { internalNotes: dto.internalNotes?.trim() || null }
          : {}),
        ...(dto.paymentTerms !== undefined
          ? { paymentTerms: dto.paymentTerms?.trim() || null }
          : {}),
        ...(dto.deliveryAddress !== undefined
          ? { deliveryAddress: dto.deliveryAddress?.trim() || null }
          : {}),
        ...(dto.billingAddress !== undefined
          ? { billingAddress: dto.billingAddress?.trim() || null }
          : {}),
        shippingCharges,
        otherCharges,
        grandTotal,
      },
      include: { items: true },
    });
  }
}
