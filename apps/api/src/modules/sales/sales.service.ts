import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  SalePaymentStatus,
  SaleStatus,
  SaleType,
} from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import { CreditManagementService } from './credit-management.service';
import {
  CheckoutSaleDto,
  CreateDraftSaleDto,
  VoidSaleDto,
} from './dto/sales.dto';
import { InvoicesService } from './invoices.service';
import { PaymentsService } from './payments.service';
import { SalesNumberService } from './sales-number.service';
import { SalesPricingService } from './sales-pricing.service';

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricingService: SalesPricingService,
    private readonly numberService: SalesNumberService,
    private readonly inventoryMovementService: InventoryMovementService,
    private readonly invoicesService: InvoicesService,
    private readonly paymentsService: PaymentsService,
    private readonly creditService: CreditManagementService,
    private readonly auditService: AuditService,
  ) {}

  async listSales(
    context: FullTenantContext,
    query: {
      status?: SaleStatus;
      paymentStatus?: SalePaymentStatus;
      saleType?: SaleType;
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
    const where: Prisma.SaleWhereInput = {
      organizationId: context.organizationId,
      branchId,
    };
    if (query.status) where.status = query.status;
    if (query.paymentStatus) where.paymentStatus = query.paymentStatus;
    if (query.saleType) where.saleType = query.saleType;
    if (query.search?.trim()) {
      const s = query.search.trim();
      where.OR = [
        { saleNumber: { contains: s, mode: 'insensitive' } },
        { walkInName: { contains: s, mode: 'insensitive' } },
        { walkInPhone: { contains: s, mode: 'insensitive' } },
        { customer: { displayName: { contains: s, mode: 'insensitive' } } },
        { customer: { primaryPhone: { contains: s, mode: 'insensitive' } } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.sale.findMany({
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
          payerCustomer: { select: { id: true, displayName: true } },
          wearerCustomer: { select: { id: true, displayName: true } },
          invoices: {
            select: { id: true, invoiceNumber: true, invoiceType: true },
          },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.sale.count({ where }),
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

  async getSale(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const sale = await this.prisma.sale.findFirst({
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
        quotation: { select: { id: true, quotationNumber: true } },
        items: {
          include: {
            wearerCustomer: {
              select: { id: true, displayName: true, customerNumber: true },
            },
          },
        },
        invoices: true,
        paymentAllocations: {
          include: {
            payment: true,
          },
        },
        returns: {
          select: {
            id: true,
            returnNumber: true,
            status: true,
            totalReturnAmount: true,
            refundedAmount: true,
            createdAt: true,
          },
        },
        refunds: true,
      },
    });
    if (!sale) {
      throw new NotFoundException('Sale not found');
    }
    return sale;
  }

  async lookupPosBarcode(context: FullTenantContext, code: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const trimmed = code.trim();
    if (!trimmed) {
      throw new BadRequestException('Barcode or SKU query is required');
    }

    const variants = await this.prisma.productVariant.findMany({
      where: {
        organizationId: context.organizationId,
        deletedAt: null,
        isActive: true,
        product: { deletedAt: null, isActive: true },
        OR: [
          { barcode: { equals: trimmed, mode: 'insensitive' } },
          { sku: { equals: trimmed, mode: 'insensitive' } },
          {
            product: { productCode: { equals: trimmed, mode: 'insensitive' } },
          },
          { product: { name: { contains: trimmed, mode: 'insensitive' } } },
          { variantName: { contains: trimmed, mode: 'insensitive' } },
        ],
      },
      include: {
        product: true,
        branchPrices: {
          where: { branchId, isActive: true },
          take: 1,
        },
        inventories: {
          where: { branchId },
          take: 1,
        },
        batches: {
          where: {
            branchId,
            quantityAvailable: { gt: 0 },
          },
          orderBy: { expiryDate: 'asc' },
          take: 5,
        },
      },
      take: 15,
    });

    return {
      items: variants.map((v) => {
        const bp = v.branchPrices[0];
        const inv = v.inventories[0];
        const effectivePrice =
          bp?.sellingPrice ?? v.sellingPrice ?? v.retailPrice ?? v.mrp ?? 0;
        return {
          productId: v.productId,
          variantId: v.id,
          productName: v.product.name,
          variantName: v.variantName,
          sku: v.sku,
          barcode: v.barcode,
          hsnCode: v.product.hsnCode,
          gstRate: v.product.gstRate,
          isPriceTaxInclusive: v.product.isPriceTaxInclusive,
          isStockTracked: true,
          isBatchTracked: v.product.requiresBatchTracking,
          sellingPrice: effectivePrice,
          availableQuantity: inv?.availableQuantity ?? 0,
          batches: v.batches,
        };
      }),
    };
  }

  async createDraftSale(context: FullTenantContext, dto: CreateDraftSaleDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    if (dto.idempotencyKey) {
      const existing = await this.prisma.sale.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: { items: true, invoices: true },
      });
      if (existing) {
        return existing;
      }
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

    return this.prisma.$transaction(async (tx) => {
      const saleNumber = await this.numberService.allocateNext(
        context.organizationId,
        `SAL:${branchId}`,
        'SAL',
        tx,
      );
      return tx.sale.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          saleNumber,
          saleType: dto.saleType ?? 'RETAIL',
          status: 'DRAFT',
          paymentStatus: 'UNPAID',
          customerId: dto.customerId ?? null,
          payerCustomerId: dto.payerCustomerId ?? null,
          wearerCustomerId: dto.wearerCustomerId ?? null,
          orderingCustomerId: dto.orderingCustomerId ?? null,
          walkInName: dto.walkInName ?? null,
          walkInPhone: dto.walkInPhone ?? null,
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
          paidAmount: 0,
          balanceDue: priced.totals.grandTotal,
          currency: priced.organization.currencyCode,
          idempotencyKey: dto.idempotencyKey ?? null,
          notes: dto.notes ?? null,
          createdById: context.userId,
          updatedById: context.userId,
          items: {
            create: priced.lines.map((line, idx) => {
              const calc = priced.totals.lines[idx];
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

  async checkoutSale(context: FullTenantContext, dto: CheckoutSaleDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    if (dto.idempotencyKey) {
      const existing = await this.prisma.sale.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: {
          items: true,
          invoices: true,
          paymentAllocations: { include: { payment: true } },
        },
      });
      if (existing && existing.status === 'COMPLETED') {
        return existing;
      }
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
      additionalCharges: dto.additionalCharges,
      applyRoundOff: true,
      enforceStockAvailability: true,
    });

    let buyerCustomer: {
      displayName: string;
      customerNumber: string;
      primaryPhone: string | null;
      email: string | null;
    } | null = null;
    if (dto.customerId) {
      buyerCustomer = await this.prisma.customer.findUnique({
        where: { id: dto.customerId },
        select: {
          displayName: true,
          customerNumber: true,
          primaryPhone: true,
          email: true,
        },
      });
    }

    const completed = await this.prisma.$transaction(async (tx) => {
      let saleRecord;
      if (dto.saleId) {
        const existingDraft = await tx.sale.findFirst({
          where: {
            id: dto.saleId,
            organizationId: context.organizationId,
            branchId,
          },
        });
        if (!existingDraft) {
          throw new NotFoundException('Draft sale not found');
        }
        if (existingDraft.status !== 'DRAFT') {
          throw new BadRequestException(
            `Sale ${existingDraft.saleNumber} is already ${existingDraft.status}`,
          );
        }
        await tx.saleItem.deleteMany({
          where: {
            saleId: existingDraft.id,
            organizationId: context.organizationId,
          },
        });
        saleRecord = await tx.sale.update({
          where: { id: existingDraft.id },
          data: {
            saleType: dto.saleType ?? existingDraft.saleType,
            status: 'COMPLETED',
            completedAt: new Date(),
            customerId: dto.customerId ?? existingDraft.customerId,
            payerCustomerId:
              dto.payerCustomerId ?? existingDraft.payerCustomerId,
            wearerCustomerId:
              dto.wearerCustomerId ?? existingDraft.wearerCustomerId,
            orderingCustomerId:
              dto.orderingCustomerId ?? existingDraft.orderingCustomerId,
            walkInName: dto.walkInName ?? existingDraft.walkInName,
            walkInPhone: dto.walkInPhone ?? existingDraft.walkInPhone,
            buyerState: dto.buyerState ?? existingDraft.buyerState,
            buyerGstin: dto.buyerGstin ?? existingDraft.buyerGstin,
            isGstBill: priced.totals.isGstBill,
            isInterState: priced.totals.isInterState,
            allowCreditSale: Boolean(dto.allowCreditSale),
            dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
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
            additionalChargeAmount: priced.totals.additionalChargeAmount,
            additionalChargesSnapshot: priced.totals
              .additionalChargesSnapshot as unknown as Prisma.InputJsonValue,
            roundOffAmount: priced.totals.roundOffAmount,
            grandTotal: priced.totals.grandTotal,
            balanceDue: priced.totals.grandTotal,
            idempotencyKey: dto.idempotencyKey ?? existingDraft.idempotencyKey,
            notes: dto.notes ?? existingDraft.notes,
            updatedById: context.userId,
            items: {
              create: priced.lines.map((line, idx) => {
                const calc = priced.totals.lines[idx];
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
      } else {
        const saleNumber = await this.numberService.allocateNext(
          context.organizationId,
          `SAL:${branchId}`,
          'SAL',
          tx,
        );
        saleRecord = await tx.sale.create({
          data: {
            organizationId: context.organizationId,
            branchId,
            saleNumber,
            saleType: dto.saleType ?? 'RETAIL',
            status: 'COMPLETED',
            paymentStatus: 'UNPAID',
            completedAt: new Date(),
            customerId: dto.customerId ?? null,
            payerCustomerId: dto.payerCustomerId ?? null,
            wearerCustomerId: dto.wearerCustomerId ?? null,
            orderingCustomerId: dto.orderingCustomerId ?? null,
            walkInName: dto.walkInName ?? null,
            walkInPhone: dto.walkInPhone ?? null,
            buyerState: dto.buyerState ?? null,
            buyerGstin: dto.buyerGstin ?? null,
            isGstBill: priced.totals.isGstBill,
            isInterState: priced.totals.isInterState,
            allowCreditSale: Boolean(dto.allowCreditSale),
            dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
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
            additionalChargeAmount: priced.totals.additionalChargeAmount,
            additionalChargesSnapshot: priced.totals
              .additionalChargesSnapshot as unknown as Prisma.InputJsonValue,
            roundOffAmount: priced.totals.roundOffAmount,
            grandTotal: priced.totals.grandTotal,
            paidAmount: 0,
            balanceDue: priced.totals.grandTotal,
            currency: priced.organization.currencyCode,
            idempotencyKey: dto.idempotencyKey ?? null,
            notes: dto.notes ?? null,
            createdById: context.userId,
            updatedById: context.userId,
            items: {
              create: priced.lines.map((line, idx) => {
                const calc = priced.totals.lines[idx];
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
      }

      for (let i = 0; i < priced.lines.length; i += 1) {
        const line = priced.lines[i];
        if (line.isStockTracked && line.variantId) {
          await this.inventoryMovementService.applyStockMutation(tx, {
            organizationId: context.organizationId,
            branchId,
            variantId: line.variantId,
            batchId: line.batchId,
            movementType: 'SALE',
            quantityDelta: line.quantity.negated(),
            referenceType: 'SALE',
            referenceId: saleRecord.id,
            referenceNumber: saleRecord.saleNumber,
            reason: `POS Sale ${saleRecord.saleNumber}`,
            performedById: context.userId,
          });
        }
      }

      const paymentResult = await this.paymentsService.recordPaymentsForSaleTx(
        tx,
        context,
        {
          sale: saleRecord,
          payments: dto.payments ?? [],
          allowCreditSale: Boolean(dto.allowCreditSale),
        },
      );

      let finalSale = paymentResult.updatedSale;
      const newBalanceDue = new Prisma.Decimal(finalSale.balanceDue);
      if (newBalanceDue.gt(0)) {
        const creditPartyId = finalSale.payerCustomerId ?? finalSale.customerId;
        if (creditPartyId) {
          const creditCheck =
            await this.creditService.validateCreditLimitAndControlsTx(
              tx,
              context,
              {
                customerId: creditPartyId,
                newCreditAmount: newBalanceDue,
                excludeSaleId: finalSale.id,
                creditOverrideReason: dto.creditOverrideReason,
              },
            );
          const defaultDueDate =
            finalSale.dueDate ??
            new Date(Date.now() + creditCheck.creditDays * 24 * 60 * 60 * 1000);
          finalSale = await tx.sale.update({
            where: { id: finalSale.id },
            data: {
              dueDate: defaultDueDate,
              creditOverrideById: creditCheck.overrideById,
              creditOverrideReason: creditCheck.overrideReason,
            },
          });
        }
      }

      const invoice = await this.invoicesService.createInvoiceForSaleTx(
        tx,
        context,
        {
          sale: { ...finalSale, items: saleRecord.items },
          organization: priced.organization,
          branch: priced.branch,
          buyerSnapshot: {
            customerId: dto.customerId ?? null,
            customerNumber: buyerCustomer?.customerNumber ?? null,
            displayName:
              buyerCustomer?.displayName ??
              dto.walkInName ??
              'Walk-in Customer',
            phone: buyerCustomer?.primaryPhone ?? dto.walkInPhone ?? null,
            email: buyerCustomer?.email ?? null,
            state:
              dto.buyerState ??
              priced.branch.state ??
              priced.organization.state,
            gstin: dto.buyerGstin ?? null,
            payerCustomerId: dto.payerCustomerId ?? null,
            wearerCustomerId: dto.wearerCustomerId ?? null,
            orderingCustomerId: dto.orderingCustomerId ?? null,
          },
        },
      );

      return {
        saleId: saleRecord.id,
        invoiceId: invoice.id,
      };
    });

    const fullSale = await this.getSale(context, completed.saleId);

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'sales.checkout.completed',
      entityType: 'Sale',
      entityId: fullSale.id,
      metadata: {
        saleNumber: fullSale.saleNumber,
        grandTotal: fullSale.grandTotal,
        paidAmount: fullSale.paidAmount,
        paymentStatus: fullSale.paymentStatus,
      },
    });

    return fullSale;
  }

  async voidSale(context: FullTenantContext, id: string, dto: VoidSaleDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const existing = await this.getSale(context, id);
    if (existing.status === 'VOIDED' || existing.status === 'CANCELLED') {
      throw new BadRequestException(`Sale is already ${existing.status}`);
    }
    if (existing.returns.length > 0) {
      throw new BadRequestException(
        'Cannot void a sale that already has sales returns',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      if (existing.status === 'COMPLETED' || existing.status === 'CONFIRMED') {
        for (const item of existing.items) {
          if (item.variantId) {
            const product = await tx.product.findUnique({
              where: { id: item.productId },
              select: { productType: true },
            });
            if (product) {
              await this.inventoryMovementService.applyStockMutation(tx, {
                organizationId: context.organizationId,
                branchId,
                variantId: item.variantId,
                batchId: item.batchId,
                movementType: 'SALE_RETURN',
                quantityDelta: new Prisma.Decimal(item.quantity),
                referenceType: 'SALE_VOID',
                referenceId: existing.id,
                referenceNumber: existing.saleNumber,
                reason: `Void sale ${existing.saleNumber}: ${dto.reason}`,
                performedById: context.userId,
              });
            }
          }
        }
      }

      await tx.sale.update({
        where: { id: existing.id },
        data: {
          status: existing.status === 'DRAFT' ? 'CANCELLED' : 'VOIDED',
          voidReason: dto.reason,
          voidedAt: new Date(),
          voidedById: context.userId,
          updatedById: context.userId,
        },
      });

      await tx.salesInvoice.updateMany({
        where: {
          saleId: existing.id,
          organizationId: context.organizationId,
          status: 'ISSUED',
        },
        data: {
          status: 'VOIDED',
          voidReason: dto.reason,
          voidedAt: new Date(),
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'sales.voided',
      entityType: 'Sale',
      entityId: existing.id,
      metadata: { reason: dto.reason },
    });

    return this.getSale(context, id);
  }

  async getReportsSummary(
    context: FullTenantContext,
    query: { from?: string; to?: string },
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const completedAtFilter: { gte?: Date; lte?: Date } = {};
    if (query.from) completedAtFilter.gte = new Date(query.from);
    if (query.to) completedAtFilter.lte = new Date(query.to);

    const saleWhere: Prisma.SaleWhereInput = {
      organizationId: context.organizationId,
      branchId,
      status: { in: ['COMPLETED', 'CONFIRMED'] },
      ...(Object.keys(completedAtFilter).length > 0
        ? { completedAt: completedAtFilter }
        : {}),
    };

    const [aggregate, paymentGroups, returnsAggregate] = await Promise.all([
      this.prisma.sale.aggregate({
        where: saleWhere,
        _count: { id: true },
        _sum: {
          subtotal: true,
          discountAmount: true,
          taxableAmount: true,
          cgstAmount: true,
          sgstAmount: true,
          igstAmount: true,
          taxAmount: true,
          grandTotal: true,
          paidAmount: true,
          balanceDue: true,
          refundedAmount: true,
        },
      }),
      this.prisma.salePayment.groupBy({
        by: ['paymentMethod'],
        where: {
          organizationId: context.organizationId,
          branchId,
          status: { in: ['RECORDED', 'CONFIRMED'] },
        },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.salesReturn.aggregate({
        where: {
          organizationId: context.organizationId,
          branchId,
          status: { in: ['APPROVED', 'COMPLETED'] },
        },
        _count: true,
        _sum: {
          totalReturnAmount: true,
          refundedAmount: true,
        },
      }),
    ]);

    return {
      totalSalesCount: aggregate._count.id,
      grossRevenue: aggregate._sum.grandTotal ?? 0,
      netTaxableSales: aggregate._sum.taxableAmount ?? 0,
      totalDiscountGiven: aggregate._sum.discountAmount ?? 0,
      totalTaxCollected: aggregate._sum.taxAmount ?? 0,
      cgstCollected: aggregate._sum.cgstAmount ?? 0,
      sgstCollected: aggregate._sum.sgstAmount ?? 0,
      igstCollected: aggregate._sum.igstAmount ?? 0,
      totalCollected: aggregate._sum.paidAmount ?? 0,
      creditOutstanding: aggregate._sum.balanceDue ?? 0,
      totalRefunded: aggregate._sum.refundedAmount ?? 0,
      returnsCount: returnsAggregate._count,
      returnsTotal: returnsAggregate._sum.totalReturnAmount ?? 0,
      paymentBreakdown: paymentGroups.map((g) => ({
        paymentMethod: g.paymentMethod,
        count: g._count,
        totalAmount: g._sum.amount ?? 0,
      })),
    };
  }
}
