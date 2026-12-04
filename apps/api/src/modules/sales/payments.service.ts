import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import {
  Prisma,
  Sale,
  SalePaymentMethod,
  SalePaymentStatus,
} from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { AddSalePaymentDto, SalePaymentInputDto } from './dto/sales.dto';
import { SalesNumberService } from './sales-number.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: SalesNumberService,
    private readonly auditService: AuditService,
  ) {}

  private hasPermission(
    context: FullTenantContext,
    permission: string,
  ): boolean {
    return context.isOwner || context.permissions.includes(permission);
  }

  async recordPaymentsForSaleTx(
    tx: Prisma.TransactionClient,
    context: FullTenantContext,
    params: {
      sale: Sale;
      payments: SalePaymentInputDto[];
      allowCreditSale: boolean;
    },
  ) {
    const grandTotal = new Prisma.Decimal(params.sale.grandTotal);
    const alreadyPaid = new Prisma.Decimal(params.sale.paidAmount);
    const incomingTotal = params.payments.reduce(
      (sum, p) => sum.add(new Prisma.Decimal(p.amount)),
      new Prisma.Decimal(0),
    );

    if (alreadyPaid.add(incomingTotal).gt(grandTotal)) {
      throw new BadRequestException(
        `Payment amount exceeds remaining balance (${grandTotal.sub(alreadyPaid).toFixed(2)})`,
      );
    }

    const newPaidAmount = alreadyPaid.add(incomingTotal);
    const newBalanceDue = grandTotal.sub(newPaidAmount);

    if (newBalanceDue.gt(0)) {
      if (!params.allowCreditSale) {
        throw new BadRequestException(
          `Full payment is required unless credit sale is enabled (balance due: ${newBalanceDue.toFixed(2)})`,
        );
      }
      if (
        !this.hasPermission(context, OPTICA_PERMISSIONS.SALES_ISSUE_CREDIT) &&
        !this.hasPermission(context, OPTICA_PERMISSIONS.SALES_CHECKOUT)
      ) {
        throw new ForbiddenException(
          'Missing permission to issue credit sale (sales.issue_credit)',
        );
      }
    }

    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    const createdPayments = [];
    for (const item of params.payments) {
      const amount = new Prisma.Decimal(item.amount);
      if (amount.lte(0)) {
        throw new BadRequestException(
          'Payment amount must be greater than zero',
        );
      }
      const paymentNumber = await this.numberService.allocateNext(
        context.organizationId,
        `PAY:${branchId}`,
        'PAY',
        tx,
      );
      const payment = await tx.salePayment.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          paymentNumber,
          customerId: params.sale.payerCustomerId ?? params.sale.customerId,
          paymentMethod: item.paymentMethod,
          status: item.isGatewayConfirmed ? 'CONFIRMED' : 'RECORDED',
          amount,
          referenceNumber: item.referenceNumber ?? null,
          isGatewayConfirmed: Boolean(item.isGatewayConfirmed),
          notes: item.notes ?? null,
          recordedById: context.userId,
          allocations: {
            create: {
              organizationId: context.organizationId,
              saleId: params.sale.id,
              allocatedAmount: amount,
            },
          },
        },
      });
      createdPayments.push(payment);
    }

    const paymentStatus: SalePaymentStatus = newBalanceDue.eq(0)
      ? 'PAID'
      : newPaidAmount.gt(0)
        ? 'PARTIAL'
        : 'UNPAID';

    const updatedSale = await tx.sale.update({
      where: { id: params.sale.id },
      data: {
        paidAmount: newPaidAmount,
        balanceDue: newBalanceDue,
        paymentStatus,
        allowCreditSale: params.allowCreditSale || params.sale.allowCreditSale,
      },
    });

    return { updatedSale, createdPayments };
  }

  async addPaymentToSale(
    context: FullTenantContext,
    saleId: string,
    dto: AddSalePaymentDto,
  ) {
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    if (dto.idempotencyKey) {
      const existingPayment = await this.prisma.salePayment.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: { allocations: true },
      });
      if (existingPayment) {
        return existingPayment;
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.findFirst({
        where: {
          id: saleId,
          organizationId: context.organizationId,
          branchId,
        },
      });
      if (!sale) {
        throw new NotFoundException('Sale not found');
      }
      if (!['CONFIRMED', 'COMPLETED'].includes(sale.status)) {
        throw new BadRequestException(
          `Cannot collect payment for sale in status ${sale.status}`,
        );
      }

      const grandTotal = new Prisma.Decimal(sale.grandTotal);
      const alreadyPaid = new Prisma.Decimal(sale.paidAmount);
      const amount = new Prisma.Decimal(dto.amount);
      if (amount.lte(0)) {
        throw new BadRequestException(
          'Payment amount must be greater than zero',
        );
      }
      if (alreadyPaid.add(amount).gt(grandTotal)) {
        throw new BadRequestException(
          `Payment exceeds balance due (${grandTotal.sub(alreadyPaid).toFixed(2)})`,
        );
      }

      const paymentNumber = await this.numberService.allocateNext(
        context.organizationId,
        `PAY:${branchId}`,
        'PAY',
        tx,
      );

      const payment = await tx.salePayment.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          paymentNumber,
          customerId: sale.payerCustomerId ?? sale.customerId,
          paymentMethod: dto.paymentMethod,
          status: dto.isGatewayConfirmed ? 'CONFIRMED' : 'RECORDED',
          amount,
          referenceNumber: dto.referenceNumber ?? null,
          isGatewayConfirmed: Boolean(dto.isGatewayConfirmed),
          idempotencyKey: dto.idempotencyKey ?? null,
          notes: dto.notes ?? null,
          recordedById: context.userId,
          allocations: {
            create: {
              organizationId: context.organizationId,
              saleId: sale.id,
              allocatedAmount: amount,
            },
          },
        },
        include: { allocations: true },
      });

      const newPaid = alreadyPaid.add(amount);
      const newBalance = grandTotal.sub(newPaid);
      const paymentStatus: SalePaymentStatus = newBalance.eq(0)
        ? 'PAID'
        : 'PARTIAL';

      await tx.sale.update({
        where: { id: sale.id },
        data: {
          paidAmount: newPaid,
          balanceDue: newBalance,
          paymentStatus,
        },
      });

      return payment;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'sales.payment.collected',
      entityType: 'SalePayment',
      entityId: result.id,
      metadata: {
        saleId,
        paymentNumber: result.paymentNumber,
        amount: result.amount,
        paymentMethod: result.paymentMethod,
      },
    });

    return result;
  }

  async listPayments(
    context: FullTenantContext,
    query: {
      paymentMethod?: SalePaymentMethod;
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
    if (query.paymentMethod) {
      where.paymentMethod = query.paymentMethod;
    }
    if (query.search?.trim()) {
      where.OR = [
        {
          paymentNumber: { contains: query.search.trim(), mode: 'insensitive' },
        },
        {
          referenceNumber: {
            contains: query.search.trim(),
            mode: 'insensitive',
          },
        },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.salePayment.findMany({
        where,
        include: {
          customer: {
            select: { id: true, displayName: true, customerNumber: true },
          },
          allocations: {
            include: {
              sale: {
                select: { id: true, saleNumber: true, grandTotal: true },
              },
            },
          },
        },
        orderBy: { paidAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.salePayment.count({ where }),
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
}
