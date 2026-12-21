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
import {
  AddSalePaymentDto,
  ReversePaymentDto,
  SalePaymentInputDto,
} from './dto/sales.dto';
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

    const collectedInputs = params.payments.filter(
      (p) => p.paymentMethod !== 'CREDIT',
    );
    const creditInputs = params.payments.filter(
      (p) => p.paymentMethod === 'CREDIT',
    );
    for (const cr of creditInputs) {
      if (new Prisma.Decimal(cr.amount).lte(0)) {
        throw new BadRequestException(
          'Credit amount must be greater than zero',
        );
      }
    }

    const incomingTotal = collectedInputs.reduce(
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
    const effectiveAllowCredit =
      params.allowCreditSale || creditInputs.length > 0;

    if (newBalanceDue.gt(0)) {
      if (!effectiveAllowCredit) {
        throw new BadRequestException(
          `Full payment is required unless credit sale is enabled (balance due: ${newBalanceDue.toFixed(2)})`,
        );
      }
      if (!params.sale.customerId && !params.sale.payerCustomerId) {
        throw new BadRequestException(
          'Anonymous credit sales are not permitted. Select a registered customer.',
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
    for (const item of collectedInputs) {
      const amount = new Prisma.Decimal(item.amount).toDecimalPlaces(2);
      if (amount.lte(0)) {
        throw new BadRequestException(
          'Payment amount must be greater than zero',
        );
      }
      let tenderedAmount: Prisma.Decimal | null = null;
      let changeAmount = new Prisma.Decimal(0);
      if (
        item.tenderedAmount !== undefined &&
        item.tenderedAmount !== null &&
        item.tenderedAmount !== ''
      ) {
        tenderedAmount = new Prisma.Decimal(
          item.tenderedAmount,
        ).toDecimalPlaces(2);
        if (tenderedAmount.lt(amount)) {
          throw new BadRequestException(
            'Tendered amount cannot be less than applied payment amount',
          );
        }
        if (item.paymentMethod !== 'CASH' && !tenderedAmount.eq(amount)) {
          throw new BadRequestException(
            'Change can only be returned on CASH payments',
          );
        }
        changeAmount = tenderedAmount.sub(amount).toDecimalPlaces(2);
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
          tenderedAmount,
          changeAmount,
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
      if (dto.paymentMethod === 'CREDIT') {
        throw new BadRequestException(
          'CREDIT cannot be recorded as a collected payment',
        );
      }
      await tx.$executeRaw`SELECT id FROM sales WHERE id = ${saleId}::uuid AND organization_id = ${context.organizationId}::uuid FOR UPDATE`;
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
      const amount = new Prisma.Decimal(dto.amount).toDecimalPlaces(2);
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

      let tenderedAmount: Prisma.Decimal | null = null;
      let changeAmount = new Prisma.Decimal(0);
      if (
        dto.tenderedAmount !== undefined &&
        dto.tenderedAmount !== null &&
        dto.tenderedAmount !== ''
      ) {
        tenderedAmount = new Prisma.Decimal(dto.tenderedAmount).toDecimalPlaces(
          2,
        );
        if (tenderedAmount.lt(amount)) {
          throw new BadRequestException(
            'Tendered amount cannot be less than applied payment amount',
          );
        }
        if (dto.paymentMethod !== 'CASH' && !tenderedAmount.eq(amount)) {
          throw new BadRequestException(
            'Change can only be returned on CASH payments',
          );
        }
        changeAmount = tenderedAmount.sub(amount).toDecimalPlaces(2);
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
          tenderedAmount,
          changeAmount,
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

  async reversePayment(
    context: FullTenantContext,
    paymentId: string,
    dto: ReversePaymentDto,
  ) {
    if (
      !this.hasPermission(context, OPTICA_PERMISSIONS.SALES_REVERSE_PAYMENT)
    ) {
      throw new ForbiddenException(
        'Missing permission to reverse payments (sales.reverse_payment)',
      );
    }
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM sale_payments WHERE id = ${paymentId}::uuid AND organization_id = ${context.organizationId}::uuid FOR UPDATE`;
      const payment = await tx.salePayment.findFirst({
        where: {
          id: paymentId,
          organizationId: context.organizationId,
          branchId,
        },
        include: { allocations: true },
      });
      if (!payment) {
        throw new NotFoundException('Payment not found');
      }
      if (payment.status === 'REVERSED') {
        throw new BadRequestException('Payment has already been reversed');
      }

      for (const alloc of payment.allocations) {
        await tx.$executeRaw`SELECT id FROM sales WHERE id = ${alloc.saleId}::uuid FOR UPDATE`;
        const sale = await tx.sale.findUnique({ where: { id: alloc.saleId } });
        if (!sale) continue;
        const allocAmt = new Prisma.Decimal(alloc.allocatedAmount);
        const newPaid = Prisma.Decimal.max(
          new Prisma.Decimal(0),
          new Prisma.Decimal(sale.paidAmount).sub(allocAmt),
        );
        const newBalance = new Prisma.Decimal(sale.grandTotal).sub(newPaid);
        const paymentStatus: SalePaymentStatus = newBalance.eq(0)
          ? 'PAID'
          : newPaid.gt(0)
            ? 'PARTIAL'
            : 'UNPAID';
        await tx.sale.update({
          where: { id: sale.id },
          data: {
            paidAmount: newPaid,
            balanceDue: newBalance,
            paymentStatus,
          },
        });
      }

      return tx.salePayment.update({
        where: { id: payment.id },
        data: {
          status: 'REVERSED',
          reversedAt: new Date(),
          reversedById: context.userId,
          reversalReason: dto.reason.trim(),
        },
        include: { allocations: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'sales.payment.reversed',
      entityType: 'SalePayment',
      entityId: updated.id,
      metadata: {
        paymentNumber: updated.paymentNumber,
        amount: updated.amount,
        reason: dto.reason.trim(),
      },
    });

    return updated;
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
