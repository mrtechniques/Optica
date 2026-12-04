import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuotationStatus } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { CreateQuotationDto, UpdateQuotationDto } from './dto/sales.dto';
import { SalesNumberService } from './sales-number.service';
import { SalesPricingService } from './sales-pricing.service';

@Injectable()
export class QuotationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricingService: SalesPricingService,
    private readonly numberService: SalesNumberService,
    private readonly auditService: AuditService,
  ) {}

  async listQuotations(
    context: FullTenantContext,
    query: {
      status?: QuotationStatus;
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
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where: Record<string, unknown> = {
      organizationId: context.organizationId,
      branchId,
    };
    if (query.status) {
      where.status = query.status;
    }
    if (query.search?.trim()) {
      where.OR = [
        {
          quotationNumber: {
            contains: query.search.trim(),
            mode: 'insensitive',
          },
        },
        {
          customer: {
            displayName: { contains: query.search.trim(), mode: 'insensitive' },
          },
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.salesQuotation.findMany({
        where,
        include: {
          customer: {
            select: {
              id: true,
              displayName: true,
              customerNumber: true,
              primaryPhone: true,
            },
          },
          wearerCustomer: { select: { id: true, displayName: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.salesQuotation.count({ where }),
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

  async getQuotation(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const quotation = await this.prisma.salesQuotation.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
      },
      include: {
        customer: {
          select: {
            id: true,
            displayName: true,
            customerNumber: true,
            primaryPhone: true,
            email: true,
          },
        },
        payerCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        wearerCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        orderingCustomer: {
          select: { id: true, displayName: true, customerNumber: true },
        },
        items: true,
        convertedSale: { select: { id: true, saleNumber: true, status: true } },
      },
    });
    if (!quotation) {
      throw new NotFoundException('Quotation not found');
    }
    return quotation;
  }

  async createQuotation(context: FullTenantContext, dto: CreateQuotationDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    await this.pricingService.validateCustomerRoles(context.organizationId, {
      customerId: dto.customerId,
      payerCustomerId: dto.payerCustomerId,
      wearerCustomerId: dto.wearerCustomerId,
      orderingCustomerId: dto.orderingCustomerId,
      itemWearerIds: dto.items.map((i) => i.wearerCustomerId),
    });

    const priced = await this.pricingService.resolveAndPriceLines(context, {
      items: dto.items,
      discountType: dto.discountType,
      discountValue: dto.discountValue,
      buyerState: dto.buyerState,
      enforceStockAvailability: false,
    });

    const quotation = await this.prisma.$transaction(async (tx) => {
      const quotationNumber = await this.numberService.allocateNext(
        context.organizationId,
        `QTN:${branchId}`,
        'QTN',
        tx,
      );

      return tx.salesQuotation.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          quotationNumber,
          status: 'DRAFT',
          customerId: dto.customerId ?? null,
          payerCustomerId: dto.payerCustomerId ?? null,
          wearerCustomerId: dto.wearerCustomerId ?? null,
          orderingCustomerId: dto.orderingCustomerId ?? null,
          buyerState: dto.buyerState ?? null,
          buyerGstin: dto.buyerGstin ?? null,
          isGstBill: priced.totals.isGstBill,
          isInterState: priced.totals.isInterState,
          discountType: dto.discountType ?? null,
          discountValue: dto.discountValue ?? 0,
          discountAmount: priced.totals.billDiscountAmount,
          discountReason: dto.discountReason ?? null,
          subtotal: priced.totals.subtotal,
          taxableAmount: priced.totals.taxableAmount,
          cgstAmount: priced.totals.cgstAmount,
          sgstAmount: priced.totals.sgstAmount,
          igstAmount: priced.totals.igstAmount,
          cessAmount: priced.totals.cessAmount,
          taxAmount: priced.totals.taxAmount,
          roundOffAmount: priced.totals.roundOffAmount,
          grandTotal: priced.totals.grandTotal,
          validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
          notes: dto.notes ?? null,
          createdById: context.userId,
          updatedById: context.userId,
          items: {
            create: priced.lines.map((line, index) => {
              const calc = priced.totals.lines[index];
              return {
                organizationId: context.organizationId,
                productId: line.productId,
                variantId: line.variantId,
                batchId: line.batchId,
                wearerCustomerId: line.wearerCustomerId,
                productNameSnapshot: line.productNameSnapshot,
                skuSnapshot: line.skuSnapshot,
                barcodeSnapshot: line.barcodeSnapshot,
                hsnCodeSnapshot: line.hsnCodeSnapshot,
                taxCategorySnapshot: line.taxCategorySnapshot,
                isPriceTaxInclusive: line.isPriceTaxInclusive,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                originalUnitPrice: line.originalUnitPrice,
                isPriceOverridden: line.isPriceOverridden,
                discountType: line.discountType,
                discountValue: line.discountValue,
                discountAmount: calc.lineDiscountAmount,
                discountReason: line.discountReason,
                gstRate: line.gstRate,
                cgstRate: calc.cgstRate,
                sgstRate: calc.sgstRate,
                igstRate: calc.igstRate,
                cessRate: calc.cessRate,
                taxableAmount: calc.taxableAmount,
                cgstAmount: calc.cgstAmount,
                sgstAmount: calc.sgstAmount,
                igstAmount: calc.igstAmount,
                cessAmount: calc.cessAmount,
                taxAmount: calc.taxAmount,
                lineTotal: calc.lineTotal,
                notes: line.notes,
              };
            }),
          },
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'sales.quotation.created',
      entityType: 'SalesQuotation',
      entityId: quotation.id,
      metadata: {
        quotationNumber: quotation.quotationNumber,
        grandTotal: quotation.grandTotal,
      },
    });

    return quotation;
  }

  async updateQuotation(
    context: FullTenantContext,
    id: string,
    dto: UpdateQuotationDto,
  ) {
    const existing = await this.getQuotation(context, id);
    if (!['DRAFT', 'SENT'].includes(existing.status)) {
      throw new BadRequestException(
        `Quotation in status ${existing.status} cannot be edited`,
      );
    }

    const itemsToPrice =
      dto.items ??
      existing.items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId,
        batchId: item.batchId,
        quantity: item.quantity.toString(),
        unitPriceOverride: item.isPriceOverridden
          ? item.unitPrice.toString()
          : undefined,
        discountType: item.discountType,
        discountValue: item.discountValue.toString(),
        discountReason: item.discountReason,
        wearerCustomerId: item.wearerCustomerId,
        notes: item.notes,
      }));

    const priced = await this.pricingService.resolveAndPriceLines(context, {
      items: itemsToPrice,
      discountType:
        dto.discountType !== undefined
          ? dto.discountType
          : existing.discountType,
      discountValue:
        dto.discountValue !== undefined
          ? dto.discountValue
          : existing.discountValue.toString(),
      buyerState:
        dto.buyerState !== undefined ? dto.buyerState : existing.buyerState,
      enforceStockAvailability: false,
    });

    return this.prisma.$transaction(async (tx) => {
      await tx.salesQuotationItem.deleteMany({
        where: { quotationId: id, organizationId: context.organizationId },
      });

      return tx.salesQuotation.update({
        where: { id },
        data: {
          customerId:
            dto.customerId !== undefined ? dto.customerId : existing.customerId,
          payerCustomerId:
            dto.payerCustomerId !== undefined
              ? dto.payerCustomerId
              : existing.payerCustomerId,
          wearerCustomerId:
            dto.wearerCustomerId !== undefined
              ? dto.wearerCustomerId
              : existing.wearerCustomerId,
          orderingCustomerId:
            dto.orderingCustomerId !== undefined
              ? dto.orderingCustomerId
              : existing.orderingCustomerId,
          buyerState:
            dto.buyerState !== undefined ? dto.buyerState : existing.buyerState,
          buyerGstin:
            dto.buyerGstin !== undefined ? dto.buyerGstin : existing.buyerGstin,
          isGstBill: priced.totals.isGstBill,
          isInterState: priced.totals.isInterState,
          discountType:
            dto.discountType !== undefined
              ? dto.discountType
              : existing.discountType,
          discountValue:
            dto.discountValue !== undefined
              ? dto.discountValue
              : existing.discountValue,
          discountAmount: priced.totals.billDiscountAmount,
          discountReason:
            dto.discountReason !== undefined
              ? dto.discountReason
              : existing.discountReason,
          subtotal: priced.totals.subtotal,
          taxableAmount: priced.totals.taxableAmount,
          cgstAmount: priced.totals.cgstAmount,
          sgstAmount: priced.totals.sgstAmount,
          igstAmount: priced.totals.igstAmount,
          cessAmount: priced.totals.cessAmount,
          taxAmount: priced.totals.taxAmount,
          roundOffAmount: priced.totals.roundOffAmount,
          grandTotal: priced.totals.grandTotal,
          validUntil:
            dto.validUntil !== undefined
              ? dto.validUntil
                ? new Date(dto.validUntil)
                : null
              : existing.validUntil,
          notes: dto.notes !== undefined ? dto.notes : existing.notes,
          updatedById: context.userId,
          items: {
            create: priced.lines.map((line, index) => {
              const calc = priced.totals.lines[index];
              return {
                organizationId: context.organizationId,
                productId: line.productId,
                variantId: line.variantId,
                batchId: line.batchId,
                wearerCustomerId: line.wearerCustomerId,
                productNameSnapshot: line.productNameSnapshot,
                skuSnapshot: line.skuSnapshot,
                barcodeSnapshot: line.barcodeSnapshot,
                hsnCodeSnapshot: line.hsnCodeSnapshot,
                taxCategorySnapshot: line.taxCategorySnapshot,
                isPriceTaxInclusive: line.isPriceTaxInclusive,
                quantity: line.quantity,
                unitPrice: line.unitPrice,
                originalUnitPrice: line.originalUnitPrice,
                isPriceOverridden: line.isPriceOverridden,
                discountType: line.discountType,
                discountValue: line.discountValue,
                discountAmount: calc.lineDiscountAmount,
                discountReason: line.discountReason,
                gstRate: line.gstRate,
                cgstRate: calc.cgstRate,
                sgstRate: calc.sgstRate,
                igstRate: calc.igstRate,
                cessRate: calc.cessRate,
                taxableAmount: calc.taxableAmount,
                cgstAmount: calc.cgstAmount,
                sgstAmount: calc.sgstAmount,
                igstAmount: calc.igstAmount,
                cessAmount: calc.cessAmount,
                taxAmount: calc.taxAmount,
                lineTotal: calc.lineTotal,
                notes: line.notes,
              };
            }),
          },
        },
        include: { items: true },
      });
    });
  }

  async transitionStatus(
    context: FullTenantContext,
    id: string,
    targetStatus: 'SENT' | 'ACCEPTED' | 'REJECTED',
  ) {
    const existing = await this.getQuotation(context, id);
    if (existing.status === 'CONVERTED' || existing.status === 'EXPIRED') {
      throw new BadRequestException(
        `Cannot transition quotation from ${existing.status} to ${targetStatus}`,
      );
    }
    return this.prisma.salesQuotation.update({
      where: { id },
      data: {
        status: targetStatus,
        updatedById: context.userId,
      },
      include: { items: true },
    });
  }

  async convertToSale(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const quotation = await this.getQuotation(context, id);
    if (quotation.status === 'CONVERTED' || quotation.convertedSale) {
      throw new BadRequestException(
        'Quotation has already been converted to a sale',
      );
    }
    if (quotation.status === 'REJECTED' || quotation.status === 'EXPIRED') {
      throw new BadRequestException(
        `Quotation in status ${quotation.status} cannot be converted`,
      );
    }
    if (
      quotation.validUntil &&
      quotation.validUntil < new Date(new Date().toISOString().slice(0, 10))
    ) {
      await this.prisma.salesQuotation.update({
        where: { id },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException('Quotation has expired');
    }

    const sale = await this.prisma.$transaction(async (tx) => {
      const saleNumber = await this.numberService.allocateNext(
        context.organizationId,
        `SAL:${branchId}`,
        'SAL',
        tx,
      );

      const createdSale = await tx.sale.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          saleNumber,
          saleType: 'QUOTATION_CONVERTED',
          status: 'DRAFT',
          paymentStatus: 'UNPAID',
          quotationId: quotation.id,
          customerId: quotation.customerId,
          payerCustomerId: quotation.payerCustomerId,
          wearerCustomerId: quotation.wearerCustomerId,
          orderingCustomerId: quotation.orderingCustomerId,
          buyerState: quotation.buyerState,
          buyerGstin: quotation.buyerGstin,
          isGstBill: quotation.isGstBill,
          isInterState: quotation.isInterState,
          discountType: quotation.discountType,
          discountValue: quotation.discountValue,
          discountAmount: quotation.discountAmount,
          discountReason: quotation.discountReason,
          subtotal: quotation.subtotal,
          taxableAmount: quotation.taxableAmount,
          cgstAmount: quotation.cgstAmount,
          sgstAmount: quotation.sgstAmount,
          igstAmount: quotation.igstAmount,
          cessAmount: quotation.cessAmount,
          taxAmount: quotation.taxAmount,
          roundOffAmount: quotation.roundOffAmount,
          grandTotal: quotation.grandTotal,
          paidAmount: 0,
          balanceDue: quotation.grandTotal,
          notes: quotation.notes,
          createdById: context.userId,
          updatedById: context.userId,
          items: {
            create: quotation.items.map((item) => ({
              organizationId: context.organizationId,
              productId: item.productId,
              variantId: item.variantId,
              batchId: item.batchId,
              wearerCustomerId: item.wearerCustomerId,
              productNameSnapshot: item.productNameSnapshot,
              skuSnapshot: item.skuSnapshot,
              barcodeSnapshot: item.barcodeSnapshot,
              hsnCodeSnapshot: item.hsnCodeSnapshot,
              taxCategorySnapshot: item.taxCategorySnapshot,
              isPriceTaxInclusive: item.isPriceTaxInclusive,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              originalUnitPrice: item.originalUnitPrice,
              isPriceOverridden: item.isPriceOverridden,
              discountType: item.discountType,
              discountValue: item.discountValue,
              discountAmount: item.discountAmount,
              discountReason: item.discountReason,
              gstRate: item.gstRate,
              cgstRate: item.cgstRate,
              sgstRate: item.sgstRate,
              igstRate: item.igstRate,
              cessRate: item.cessRate,
              taxableAmount: item.taxableAmount,
              cgstAmount: item.cgstAmount,
              sgstAmount: item.sgstAmount,
              igstAmount: item.igstAmount,
              cessAmount: item.cessAmount,
              taxAmount: item.taxAmount,
              lineTotal: item.lineTotal,
              notes: item.notes,
            })),
          },
        },
        include: { items: true },
      });

      await tx.salesQuotation.update({
        where: { id: quotation.id },
        data: {
          status: 'CONVERTED',
          convertedAt: new Date(),
          updatedById: context.userId,
        },
      });

      return createdSale;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'sales.quotation.converted',
      entityType: 'SalesQuotation',
      entityId: quotation.id,
      metadata: { saleId: sale.id, saleNumber: sale.saleNumber },
    });

    return sale;
  }
}
