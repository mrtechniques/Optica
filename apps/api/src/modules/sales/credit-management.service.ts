import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { OPTICA_PERMISSIONS } from '@optica/shared';
import { Prisma, SalePaymentStatus } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  CollectCustomerCreditDto,
  UpdateCustomerCreditSettingsDto,
} from './dto/sales.dto';
import { SalesNumberService } from './sales-number.service';

@Injectable()
export class CreditManagementService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly numberService: SalesNumberService,
    private readonly auditService: AuditService,
  ) {}

  private hasPermission(context: FullTenantContext, perm: string): boolean {
    return (
      context.isOwner ||
      context.isSuperAdmin ||
      context.permissions.includes(perm)
    );
  }

  private getOrgTodayDate(timezone: string): Date {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone || 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const ymd = fmt.format(new Date());
    return new Date(`${ymd}T00:00:00.000Z`);
  }

  async validateCreditLimitAndControlsTx(
    tx: Prisma.TransactionClient,
    context: FullTenantContext,
    params: {
      customerId: string;
      newCreditAmount: Prisma.Decimal;
      excludeSaleId?: string;
      creditOverrideReason?: string | null;
    },
  ): Promise<{
    creditDays: number;
    overrideById: string | null;
    overrideReason: string | null;
  }> {
    const customer = await tx.customer.findFirst({
      where: {
        id: params.customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        displayName: true,
        creditLimit: true,
        creditDays: true,
        creditBlocked: true,
      },
    });
    if (!customer) {
      throw new NotFoundException('Credit customer not found');
    }

    const outstandingAgg = await tx.sale.aggregate({
      where: {
        organizationId: context.organizationId,
        ...(params.excludeSaleId ? { id: { not: params.excludeSaleId } } : {}),
        OR: [
          { payerCustomerId: params.customerId },
          { customerId: params.customerId, payerCustomerId: null },
        ],
        status: { in: ['CONFIRMED', 'COMPLETED'] },
        balanceDue: { gt: 0 },
      },
      _sum: { balanceDue: true },
    });

    const currentOutstanding = new Prisma.Decimal(
      outstandingAgg._sum.balanceDue ?? 0,
    );
    const projectedOutstanding = currentOutstanding.add(params.newCreditAmount);
    const creditLimit = new Prisma.Decimal(customer.creditLimit ?? 0);

    const limitExceeded =
      creditLimit.gt(0) && projectedOutstanding.gt(creditLimit);
    const needsOverride = customer.creditBlocked || limitExceeded;

    if (!needsOverride) {
      return {
        creditDays: customer.creditDays ?? 30,
        overrideById: null,
        overrideReason: null,
      };
    }

    if (
      !this.hasPermission(
        context,
        OPTICA_PERMISSIONS.SALES_OVERRIDE_CREDIT_LIMIT,
      )
    ) {
      const reason = customer.creditBlocked
        ? `Customer ${customer.displayName} is blocked from new credit sales`
        : `Credit limit (${creditLimit.toFixed(2)}) exceeded; projected balance ${projectedOutstanding.toFixed(2)}`;
      throw new ForbiddenException(
        `${reason}. Requires sales.override_credit_limit permission.`,
      );
    }

    if (!params.creditOverrideReason?.trim()) {
      throw new BadRequestException(
        'A creditOverrideReason is required when overriding a credit block or credit limit',
      );
    }

    return {
      creditDays: customer.creditDays ?? 30,
      overrideById: context.userId,
      overrideReason: params.creditOverrideReason.trim(),
    };
  }

  async getCreditDashboard(
    context: FullTenantContext,
    requestedBranchId?: string,
  ) {
    const branchIds = requestedBranchId
      ? [requestedBranchId]
      : context.isOwner || context.isSuperAdmin
        ? null
        : context.authorizedBranchIds;

    if (
      requestedBranchId &&
      !context.isOwner &&
      !context.isSuperAdmin &&
      !context.authorizedBranchIds.includes(requestedBranchId)
    ) {
      throw new ForbiddenException('Unauthorized branch for credit dashboard');
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: context.organizationId },
      select: { timezone: true },
    });
    const todayUtc = this.getOrgTodayDate(org?.timezone ?? 'Asia/Kolkata');

    const baseWhere: Prisma.SaleWhereInput = {
      organizationId: context.organizationId,
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      status: { in: ['CONFIRMED', 'COMPLETED'] },
    };

    const [openCreditSales, settledCreditCount] = await Promise.all([
      this.prisma.sale.findMany({
        where: { ...baseWhere, balanceDue: { gt: 0 } },
        select: {
          id: true,
          saleNumber: true,
          branchId: true,
          customerId: true,
          payerCustomerId: true,
          grandTotal: true,
          paidAmount: true,
          balanceDue: true,
          paymentStatus: true,
          dueDate: true,
          createdAt: true,
          branch: { select: { id: true, name: true, code: true } },
          customer: {
            select: {
              id: true,
              displayName: true,
              customerNumber: true,
              creditLimit: true,
              creditBlocked: true,
            },
          },
          payerCustomer: {
            select: {
              id: true,
              displayName: true,
              customerNumber: true,
              creditLimit: true,
              creditBlocked: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.sale.count({
        where: {
          ...baseWhere,
          allowCreditSale: true,
          paymentStatus: 'PAID',
          balanceDue: 0,
        },
      }),
    ]);

    let totalOutstandingCredit = 0;
    let currentReceivables = 0;
    let overdueReceivables = 0;
    let partialPaymentsCount = 0;

    const ageingBuckets = {
      notYetDue: 0,
      days1To30: 0,
      days31To60: 0,
      days61To90: 0,
      daysOver90: 0,
    };

    const customerMap = new Map<
      string,
      {
        customerId: string;
        customerName: string;
        customerNumber: string | null;
        creditLimit: number;
        creditBlocked: boolean;
        outstandingBalance: number;
        overdueBalance: number;
        openInvoicesCount: number;
      }
    >();

    const branchMap = new Map<
      string,
      {
        branchId: string;
        branchName: string;
        outstandingBalance: number;
        overdueBalance: number;
        openInvoicesCount: number;
      }
    >();

    for (const sale of openCreditSales) {
      const bal = Number(new Prisma.Decimal(sale.balanceDue).toFixed(2));
      totalOutstandingCredit = Number(
        (totalOutstandingCredit + bal).toFixed(2),
      );
      if (sale.paymentStatus === 'PARTIAL') {
        partialPaymentsCount += 1;
      }

      const refDate = sale.dueDate
        ? new Date(`${sale.dueDate.toISOString().slice(0, 10)}T00:00:00.000Z`)
        : new Date(
            `${sale.createdAt.toISOString().slice(0, 10)}T00:00:00.000Z`,
          );
      const daysOverdue = Math.floor(
        (todayUtc.getTime() - refDate.getTime()) / 86_400_000,
      );

      if (daysOverdue <= 0) {
        currentReceivables = Number((currentReceivables + bal).toFixed(2));
        ageingBuckets.notYetDue = Number(
          (ageingBuckets.notYetDue + bal).toFixed(2),
        );
      } else {
        overdueReceivables = Number((overdueReceivables + bal).toFixed(2));
        if (daysOverdue <= 30) {
          ageingBuckets.days1To30 = Number(
            (ageingBuckets.days1To30 + bal).toFixed(2),
          );
        } else if (daysOverdue <= 60) {
          ageingBuckets.days31To60 = Number(
            (ageingBuckets.days31To60 + bal).toFixed(2),
          );
        } else if (daysOverdue <= 90) {
          ageingBuckets.days61To90 = Number(
            (ageingBuckets.days61To90 + bal).toFixed(2),
          );
        } else {
          ageingBuckets.daysOver90 = Number(
            (ageingBuckets.daysOver90 + bal).toFixed(2),
          );
        }
      }

      const party = sale.payerCustomer ?? sale.customer;
      const partyId = party?.id ?? 'UNLINKED';
      const cEntry = customerMap.get(partyId) ?? {
        customerId: partyId,
        customerName: party?.displayName ?? 'Unknown Customer',
        customerNumber: party?.customerNumber ?? null,
        creditLimit: party
          ? Number(new Prisma.Decimal(party.creditLimit ?? 0).toFixed(2))
          : 0,
        creditBlocked: Boolean(party?.creditBlocked),
        outstandingBalance: 0,
        overdueBalance: 0,
        openInvoicesCount: 0,
      };
      cEntry.outstandingBalance = Number(
        (cEntry.outstandingBalance + bal).toFixed(2),
      );
      if (daysOverdue > 0) {
        cEntry.overdueBalance = Number(
          (cEntry.overdueBalance + bal).toFixed(2),
        );
      }
      cEntry.openInvoicesCount += 1;
      customerMap.set(partyId, cEntry);

      const bEntry = branchMap.get(sale.branchId) ?? {
        branchId: sale.branchId,
        branchName: sale.branch.name,
        outstandingBalance: 0,
        overdueBalance: 0,
        openInvoicesCount: 0,
      };
      bEntry.outstandingBalance = Number(
        (bEntry.outstandingBalance + bal).toFixed(2),
      );
      if (daysOverdue > 0) {
        bEntry.overdueBalance = Number(
          (bEntry.overdueBalance + bal).toFixed(2),
        );
      }
      bEntry.openInvoicesCount += 1;
      branchMap.set(sale.branchId, bEntry);
    }

    return {
      summary: {
        totalOutstandingCredit,
        currentReceivables,
        overdueReceivables,
        partialPaymentsCount,
        fullySettledCount: settledCreditCount,
        openCreditInvoicesCount: openCreditSales.length,
      },
      ageingBuckets,
      customerWiseBalances: Array.from(customerMap.values()).sort(
        (a, b) => b.outstandingBalance - a.outstandingBalance,
      ),
      branchWiseReceivables: Array.from(branchMap.values()),
      openInvoices: openCreditSales.map((s) => ({
        id: s.id,
        saleNumber: s.saleNumber,
        branchName: s.branch.name,
        customerId: (s.payerCustomer ?? s.customer)?.id ?? null,
        customerName: (s.payerCustomer ?? s.customer)?.displayName ?? 'Unknown',
        grandTotal: Number(new Prisma.Decimal(s.grandTotal).toFixed(2)),
        paidAmount: Number(new Prisma.Decimal(s.paidAmount).toFixed(2)),
        balanceDue: Number(new Prisma.Decimal(s.balanceDue).toFixed(2)),
        paymentStatus: s.paymentStatus,
        dueDate: s.dueDate,
        createdAt: s.createdAt,
      })),
    };
  }

  async getCustomerCreditLedger(
    context: FullTenantContext,
    customerId: string,
  ) {
    const customer = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: {
        id: true,
        displayName: true,
        customerNumber: true,
        primaryPhone: true,
        creditLimit: true,
        creditDays: true,
        creditBlocked: true,
      },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found');
    }

    const [sales, payments] = await Promise.all([
      this.prisma.sale.findMany({
        where: {
          organizationId: context.organizationId,
          OR: [
            { payerCustomerId: customerId },
            { customerId, payerCustomerId: null },
          ],
          status: { in: ['CONFIRMED', 'COMPLETED'] },
        },
        select: {
          id: true,
          saleNumber: true,
          grandTotal: true,
          paidAmount: true,
          balanceDue: true,
          paymentStatus: true,
          dueDate: true,
          createdAt: true,
          branch: { select: { name: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.salePayment.findMany({
        where: {
          organizationId: context.organizationId,
          customerId,
        },
        include: {
          allocations: {
            include: { sale: { select: { id: true, saleNumber: true } } },
          },
        },
        orderBy: { paidAt: 'desc' },
      }),
    ]);

    const currentOutstanding = sales.reduce(
      (sum, s) => sum + Number(new Prisma.Decimal(s.balanceDue).toFixed(2)),
      0,
    );

    return {
      customer: {
        ...customer,
        creditLimit: Number(
          new Prisma.Decimal(customer.creditLimit ?? 0).toFixed(2),
        ),
        currentOutstanding: Number(currentOutstanding.toFixed(2)),
      },
      sales,
      payments,
    };
  }

  async collectCustomerCredit(
    context: FullTenantContext,
    dto: CollectCustomerCreditDto,
  ) {
    if (dto.paymentMethod === 'CREDIT') {
      throw new BadRequestException(
        'CREDIT cannot be used to settle a credit balance',
      );
    }
    const branchId = context.activeBranchId;
    if (!branchId) {
      throw new BadRequestException('Active branch context is required');
    }
    if (dto.idempotencyKey) {
      const existing = await this.prisma.salePayment.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: { allocations: true },
      });
      if (existing) return existing;
    }

    const totalAmount = new Prisma.Decimal(dto.amount).toDecimalPlaces(2);
    if (totalAmount.lte(0)) {
      throw new BadRequestException(
        'Collection amount must be greater than zero',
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
      if (tenderedAmount.lt(totalAmount)) {
        throw new BadRequestException(
          'Tendered amount cannot be less than applied collection amount',
        );
      }
      if (dto.paymentMethod !== 'CASH' && !tenderedAmount.eq(totalAmount)) {
        throw new BadRequestException(
          'Change can only be returned on CASH payments',
        );
      }
      changeAmount = tenderedAmount.sub(totalAmount).toDecimalPlaces(2);
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      const customer = await tx.customer.findFirst({
        where: {
          id: dto.customerId,
          organizationId: context.organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!customer) {
        throw new NotFoundException('Customer not found');
      }

      const openSales = await tx.sale.findMany({
        where: {
          organizationId: context.organizationId,
          branchId,
          OR: [
            { payerCustomerId: dto.customerId },
            { customerId: dto.customerId, payerCustomerId: null },
          ],
          status: { in: ['CONFIRMED', 'COMPLETED'] },
          balanceDue: { gt: 0 },
          ...(dto.allocations?.length
            ? { id: { in: dto.allocations.map((a) => a.saleId) } }
            : {}),
        },
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      });

      if (openSales.length === 0) {
        throw new BadRequestException(
          'No open credit sales found for this customer in the active branch',
        );
      }

      for (const s of openSales) {
        await tx.$executeRaw`SELECT id FROM sales WHERE id = ${s.id}::uuid FOR UPDATE`;
      }

      const allocationPlan: Array<{ saleId: string; amount: Prisma.Decimal }> =
        [];
      if (dto.allocations && dto.allocations.length > 0) {
        let plannedTotal = new Prisma.Decimal(0);
        const saleMap = new Map(openSales.map((s) => [s.id, s]));
        for (const reqAlloc of dto.allocations) {
          const target = saleMap.get(reqAlloc.saleId);
          if (!target) {
            throw new BadRequestException(
              `Sale ${reqAlloc.saleId} is not open for this customer`,
            );
          }
          const amt = new Prisma.Decimal(reqAlloc.amount).toDecimalPlaces(2);
          if (amt.lte(0) || amt.gt(target.balanceDue)) {
            throw new BadRequestException(
              `Invalid allocation amount for sale ${target.saleNumber}`,
            );
          }
          plannedTotal = plannedTotal.add(amt);
          allocationPlan.push({ saleId: target.id, amount: amt });
        }
        if (!plannedTotal.eq(totalAmount)) {
          throw new BadRequestException(
            `Allocated sum (${plannedTotal.toFixed(2)}) must equal collection amount (${totalAmount.toFixed(2)})`,
          );
        }
      } else {
        let remaining = totalAmount;
        for (const s of openSales) {
          if (remaining.lte(0)) break;
          const due = new Prisma.Decimal(s.balanceDue);
          const apply = Prisma.Decimal.min(remaining, due);
          if (apply.gt(0)) {
            allocationPlan.push({ saleId: s.id, amount: apply });
            remaining = remaining.sub(apply);
          }
        }
        if (remaining.gt(0)) {
          throw new BadRequestException(
            `Collection amount exceeds total customer balance due by ${remaining.toFixed(2)}`,
          );
        }
      }

      const paymentNumber = await this.numberService.allocateNext(
        context.organizationId,
        `PAY:${branchId}`,
        'PAY',
        tx,
      );

      const createdPayment = await tx.salePayment.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          paymentNumber,
          customerId: dto.customerId,
          paymentMethod: dto.paymentMethod,
          status: 'RECORDED',
          amount: totalAmount,
          tenderedAmount,
          changeAmount,
          referenceNumber: dto.referenceNumber ?? null,
          idempotencyKey: dto.idempotencyKey ?? null,
          notes: dto.notes ?? null,
          recordedById: context.userId,
          allocations: {
            create: allocationPlan.map((a) => ({
              organizationId: context.organizationId,
              saleId: a.saleId,
              allocatedAmount: a.amount,
            })),
          },
        },
        include: { allocations: true },
      });

      const saleMap = new Map(openSales.map((s) => [s.id, s]));
      for (const a of allocationPlan) {
        const s = saleMap.get(a.saleId)!;
        const newPaid = new Prisma.Decimal(s.paidAmount).add(a.amount);
        const newBalance = new Prisma.Decimal(s.grandTotal).sub(newPaid);
        const paymentStatus: SalePaymentStatus = newBalance.eq(0)
          ? 'PAID'
          : 'PARTIAL';
        await tx.sale.update({
          where: { id: s.id },
          data: {
            paidAmount: newPaid,
            balanceDue: newBalance,
            paymentStatus,
          },
        });
      }

      return createdPayment;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'sales.credit.collected',
      entityType: 'SalePayment',
      entityId: payment.id,
      metadata: {
        customerId: dto.customerId,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        allocationsCount: payment.allocations.length,
      },
    });

    return payment;
  }

  async updateCustomerCreditSettings(
    context: FullTenantContext,
    customerId: string,
    dto: UpdateCustomerCreditSettingsDto,
  ) {
    const existing = await this.prisma.customer.findFirst({
      where: {
        id: customerId,
        organizationId: context.organizationId,
        deletedAt: null,
      },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException('Customer not found');
    }

    const data: Prisma.CustomerUpdateInput = {};
    if (dto.creditLimit !== undefined) {
      const limit = new Prisma.Decimal(dto.creditLimit).toDecimalPlaces(2);
      if (limit.lt(0)) {
        throw new BadRequestException('Credit limit cannot be negative');
      }
      data.creditLimit = limit;
    }
    if (dto.creditDays !== undefined) {
      if (dto.creditDays < 0 || dto.creditDays > 365) {
        throw new BadRequestException('Credit days must be between 0 and 365');
      }
      data.creditDays = dto.creditDays;
    }
    if (dto.creditBlocked !== undefined) {
      data.creditBlocked = dto.creditBlocked;
    }

    const updated = await this.prisma.customer.update({
      where: { id: customerId },
      data,
      select: {
        id: true,
        displayName: true,
        creditLimit: true,
        creditDays: true,
        creditBlocked: true,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'customer.credit_settings.updated',
      entityType: 'Customer',
      entityId: customerId,
      metadata: data,
    });

    return updated;
  }
}
