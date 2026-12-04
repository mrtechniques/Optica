import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, SalePaymentStatus, SalesReturnStatus } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { InventoryMovementService } from '../inventory/inventory-movement.service';
import {
  CheckoutSaleDto,
  CreateSalesReturnDto,
  IssueRefundDto,
} from './dto/sales.dto';
import { InvoicesService } from './invoices.service';
import { SalesNumberService } from './sales-number.service';
import { SalesService } from './sales.service';

@Injectable()
export class SalesReturnsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: SalesNumberService,
    private readonly inventoryMovementService: InventoryMovementService,
    private readonly invoicesService: InvoicesService,
    private readonly salesService: SalesService,
    private readonly auditService: AuditService,
  ) {}

  async listReturns(
    context: FullTenantContext,
    query: {
      status?: SalesReturnStatus;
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
    const where: Prisma.SalesReturnWhereInput = {
      organizationId: context.organizationId,
      branchId,
    };
    if (query.status) where.status = query.status;
    if (query.search?.trim()) {
      where.OR = [
        {
          returnNumber: { contains: query.search.trim(), mode: 'insensitive' },
        },
        {
          sale: {
            saleNumber: { contains: query.search.trim(), mode: 'insensitive' },
          },
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.salesReturn.findMany({
        where,
        include: {
          sale: {
            select: {
              id: true,
              saleNumber: true,
              customer: { select: { id: true, displayName: true } },
              walkInName: true,
            },
          },
          creditNote: { select: { id: true, invoiceNumber: true } },
          exchangeSale: { select: { id: true, saleNumber: true } },
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.salesReturn.count({ where }),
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

  async getReturn(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const ret = await this.prisma.salesReturn.findFirst({
      where: {
        id,
        organizationId: context.organizationId,
        branchId,
      },
      include: {
        sale: {
          include: {
            customer: {
              select: { id: true, displayName: true, customerNumber: true },
            },
          },
        },
        items: {
          include: {
            saleItem: true,
          },
        },
        creditNote: true,
        refunds: true,
        exchangeSale: {
          select: { id: true, saleNumber: true, grandTotal: true },
        },
      },
    });
    if (!ret) {
      throw new NotFoundException('Sales return not found');
    }
    return ret;
  }

  async createReturn(context: FullTenantContext, dto: CreateSalesReturnDto) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const sale = await this.prisma.sale.findFirst({
      where: {
        id: dto.saleId,
        organizationId: context.organizationId,
        branchId,
      },
      include: { items: true },
    });
    if (!sale) {
      throw new NotFoundException('Original sale not found');
    }
    if (!['COMPLETED', 'CONFIRMED'].includes(sale.status)) {
      throw new BadRequestException(
        `Cannot create return for sale in status ${sale.status}`,
      );
    }

    const saleItemMap = new Map(sale.items.map((i) => [i.id, i]));
    let totalTaxable = new Prisma.Decimal(0);
    let totalCgst = new Prisma.Decimal(0);
    let totalSgst = new Prisma.Decimal(0);
    let totalIgst = new Prisma.Decimal(0);
    let totalCess = new Prisma.Decimal(0);
    let totalTax = new Prisma.Decimal(0);
    let totalAmount = new Prisma.Decimal(0);

    const preparedItems = dto.items.map((item) => {
      const saleItem = saleItemMap.get(item.saleItemId);
      if (!saleItem) {
        throw new BadRequestException(
          `Sale item ${item.saleItemId} does not belong to sale ${sale.saleNumber}`,
        );
      }
      const reqQty = new Prisma.Decimal(item.quantity);
      const maxReturnable = new Prisma.Decimal(saleItem.quantity).sub(
        saleItem.returnedQuantity,
      );
      if (reqQty.lte(0) || reqQty.gt(maxReturnable)) {
        throw new BadRequestException(
          `Invalid return quantity for ${saleItem.productNameSnapshot}: max returnable is ${maxReturnable.toString()}`,
        );
      }

      const ratio = reqQty.div(saleItem.quantity);
      const taxable = new Prisma.Decimal(saleItem.taxableAmount)
        .mul(ratio)
        .toDecimalPlaces(2);
      const cgst = new Prisma.Decimal(saleItem.cgstAmount)
        .mul(ratio)
        .toDecimalPlaces(2);
      const sgst = new Prisma.Decimal(saleItem.sgstAmount)
        .mul(ratio)
        .toDecimalPlaces(2);
      const igst = new Prisma.Decimal(saleItem.igstAmount)
        .mul(ratio)
        .toDecimalPlaces(2);
      const cess = new Prisma.Decimal(saleItem.cessAmount)
        .mul(ratio)
        .toDecimalPlaces(2);
      const tax = cgst.add(sgst).add(igst).add(cess);
      const lineTotal = taxable.add(tax);

      totalTaxable = totalTaxable.add(taxable);
      totalCgst = totalCgst.add(cgst);
      totalSgst = totalSgst.add(sgst);
      totalIgst = totalIgst.add(igst);
      totalCess = totalCess.add(cess);
      totalTax = totalTax.add(tax);
      totalAmount = totalAmount.add(lineTotal);

      return {
        organizationId: context.organizationId,
        saleItemId: saleItem.id,
        productId: saleItem.productId,
        variantId: saleItem.variantId,
        batchId: saleItem.batchId,
        quantity: reqQty,
        isRestockable: item.isRestockable ?? true,
        conditionNote: item.conditionNote ?? null,
        taxableAmount: taxable,
        cgstAmount: cgst,
        sgstAmount: sgst,
        igstAmount: igst,
        cessAmount: cess,
        taxAmount: tax,
        lineTotal,
      };
    });

    const created = await this.prisma.$transaction(async (tx) => {
      const returnNumber = await this.numberService.allocateNext(
        context.organizationId,
        `RET:${branchId}`,
        'RET',
        tx,
      );

      return tx.salesReturn.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          saleId: sale.id,
          returnNumber,
          status: 'DRAFT',
          reason: dto.reason,
          reasonDetails: dto.reasonDetails ?? null,
          isExchange: Boolean(dto.isExchange),
          taxableAmount: totalTaxable,
          cgstAmount: totalCgst,
          sgstAmount: totalSgst,
          igstAmount: totalIgst,
          cessAmount: totalCess,
          taxAmount: totalTax,
          totalReturnAmount: totalAmount,
          createdById: context.userId,
          items: { create: preparedItems },
        },
        include: { items: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'sales.return.created',
      entityType: 'SalesReturn',
      entityId: created.id,
      metadata: {
        returnNumber: created.returnNumber,
        saleId: sale.id,
        totalReturnAmount: created.totalReturnAmount,
      },
    });

    return created;
  }

  async approveReturn(context: FullTenantContext, id: string) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const existing = await this.getReturn(context, id);
    if (existing.status !== 'DRAFT') {
      throw new BadRequestException(
        `Return ${existing.returnNumber} is already ${existing.status}`,
      );
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: context.organizationId },
      select: { financialYearStartMonth: true },
    });

    const approved = await this.prisma.$transaction(async (tx) => {
      for (const item of existing.items) {
        const currentSaleItem = await tx.saleItem.findUnique({
          where: { id: item.saleItemId },
        });
        if (!currentSaleItem) {
          throw new NotFoundException('Sale item not found');
        }
        const remaining = new Prisma.Decimal(currentSaleItem.quantity).sub(
          currentSaleItem.returnedQuantity,
        );
        if (new Prisma.Decimal(item.quantity).gt(remaining)) {
          throw new BadRequestException(
            'Return quantity exceeds remaining returnable quantity',
          );
        }

        await tx.saleItem.update({
          where: { id: item.saleItemId },
          data: {
            returnedQuantity: new Prisma.Decimal(
              currentSaleItem.returnedQuantity,
            ).add(item.quantity),
          },
        });

        if (item.isRestockable && item.variantId) {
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
              referenceType: 'SALES_RETURN',
              referenceId: existing.id,
              referenceNumber: existing.returnNumber,
              reason: `Sales Return ${existing.returnNumber}`,
              performedById: context.userId,
            });
          }
        }
      }

      const updatedReturn = await tx.salesReturn.update({
        where: { id: existing.id },
        data: {
          status: 'APPROVED',
          approvedById: context.userId,
          approvedAt: new Date(),
        },
        include: { items: true },
      });

      await this.invoicesService.createCreditNoteForReturnTx(tx, context, {
        salesReturn: updatedReturn,
        sale: existing.sale,
        financialYearStartMonth: org?.financialYearStartMonth ?? 4,
      });

      return updatedReturn;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'sales.return.approved',
      entityType: 'SalesReturn',
      entityId: approved.id,
      metadata: { returnNumber: approved.returnNumber },
    });

    return this.getReturn(context, id);
  }

  async issueRefund(
    context: FullTenantContext,
    returnId: string,
    dto: IssueRefundDto,
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const ret = await this.getReturn(context, returnId);
    if (!['APPROVED', 'COMPLETED'].includes(ret.status)) {
      throw new BadRequestException(
        'Sales return must be approved before issuing a refund',
      );
    }

    const amount = new Prisma.Decimal(dto.amount);
    if (amount.lte(0)) {
      throw new BadRequestException('Refund amount must be greater than zero');
    }

    const remainingReturnRefundable = new Prisma.Decimal(
      ret.totalReturnAmount,
    ).sub(ret.refundedAmount);
    if (amount.gt(remainingReturnRefundable)) {
      throw new BadRequestException(
        `Refund exceeds return amount (${remainingReturnRefundable.toFixed(2)})`,
      );
    }

    const salePaidRemaining = new Prisma.Decimal(ret.sale.paidAmount).sub(
      ret.sale.refundedAmount,
    );
    if (amount.gt(salePaidRemaining)) {
      throw new BadRequestException(
        `Refund exceeds net paid amount on sale (${salePaidRemaining.toFixed(2)})`,
      );
    }

    const refund = await this.prisma.$transaction(async (tx) => {
      const refundNumber = await this.numberService.allocateNext(
        context.organizationId,
        `REF:${branchId}`,
        'REF',
        tx,
      );

      const createdRefund = await tx.saleRefund.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          saleId: ret.saleId,
          salesReturnId: ret.id,
          refundNumber,
          paymentMethod: dto.paymentMethod,
          amount,
          referenceNumber: dto.referenceNumber ?? null,
          notes: dto.notes ?? null,
          issuedById: context.userId,
        },
      });

      const newReturnRefunded = new Prisma.Decimal(ret.refundedAmount).add(
        amount,
      );
      await tx.salesReturn.update({
        where: { id: ret.id },
        data: {
          refundedAmount: newReturnRefunded,
          status: newReturnRefunded.eq(ret.totalReturnAmount)
            ? 'COMPLETED'
            : ret.status,
        },
      });

      const newSaleRefunded = new Prisma.Decimal(ret.sale.refundedAmount).add(
        amount,
      );
      const paymentStatus: SalePaymentStatus = newSaleRefunded.gte(
        ret.sale.paidAmount,
      )
        ? 'REFUNDED'
        : 'PARTIALLY_REFUNDED';

      await tx.sale.update({
        where: { id: ret.saleId },
        data: {
          refundedAmount: newSaleRefunded,
          paymentStatus,
        },
      });

      return createdRefund;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'sales.refund.issued',
      entityType: 'SaleRefund',
      entityId: refund.id,
      metadata: {
        refundNumber: refund.refundNumber,
        salesReturnId: ret.id,
        amount: refund.amount,
      },
    });

    return refund;
  }

  async createExchangeSale(
    context: FullTenantContext,
    returnId: string,
    dto: CheckoutSaleDto,
  ) {
    const ret = await this.getReturn(context, returnId);
    if (!['APPROVED', 'COMPLETED'].includes(ret.status)) {
      throw new BadRequestException(
        'Sales return must be approved before creating an exchange sale',
      );
    }
    if (ret.exchangeSaleId) {
      throw new BadRequestException(
        'An exchange sale has already been linked to this return',
      );
    }

    const exchangeSale = await this.salesService.checkoutSale(context, {
      ...dto,
      saleType: 'EXCHANGE',
      customerId: dto.customerId ?? ret.sale.customerId,
      payerCustomerId: dto.payerCustomerId ?? ret.sale.payerCustomerId,
      wearerCustomerId: dto.wearerCustomerId ?? ret.sale.wearerCustomerId,
    });

    await this.prisma.salesReturn.update({
      where: { id: ret.id },
      data: {
        isExchange: true,
        exchangeSaleId: exchangeSale.id,
        status: 'COMPLETED',
      },
    });

    return exchangeSale;
  }
}
