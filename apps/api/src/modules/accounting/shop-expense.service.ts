import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ExpenseApprovalStatus, Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  nextAccountingSequence,
  parseDateOnly,
  SYSTEM_LEDGER_CODES,
  toDecimal,
  toNum,
} from './accounting-helpers';
import { AccountingPostingService } from './accounting-posting.service';
import { ChartOfAccountsService } from './chart-of-accounts.service';
import {
  ApproveRejectExpenseDto,
  CreateExpenseCategoryDto,
  CreateShopExpenseDto,
} from './dto/petty-cash-expense.dto';

const DEFAULT_EXPENSE_CATEGORIES = [
  { code: 'RENT', name: 'Rent' },
  { code: 'ELECTRICITY', name: 'Electricity' },
  { code: 'WATER', name: 'Water' },
  { code: 'INTERNET', name: 'Internet' },
  { code: 'SALARIES', name: 'Salaries' },
  { code: 'MAINTENANCE', name: 'Maintenance' },
  { code: 'MARKETING', name: 'Marketing' },
  { code: 'TRAVEL', name: 'Travel' },
  { code: 'STATIONERY', name: 'Stationery' },
  { code: 'PETTY_CASH', name: 'Petty Cash Expenses' },
  { code: 'OTHER', name: 'Other Expenses' },
] as const;

@Injectable()
export class ShopExpenseService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly coaService: ChartOfAccountsService,
    private readonly postingService: AccountingPostingService,
    private readonly auditService: AuditService,
  ) {}

  private requireBranchId(context: FullTenantContext): string {
    if (!context.activeBranchId) {
      throw new BadRequestException('Active branch context is required');
    }
    return context.activeBranchId;
  }

  async listCategories(organizationId: string) {
    const existing = await this.prisma.expenseCategory.findMany({
      where: { organizationId, isActive: true },
      orderBy: [{ isSystemDefault: 'desc' }, { name: 'asc' }],
    });
    if (existing.length > 0) return existing;

    await this.prisma.expenseCategory.createMany({
      data: DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
        organizationId,
        code: c.code,
        name: c.name,
        isSystemDefault: true,
        isActive: true,
      })),
      skipDuplicates: true,
    });

    return this.prisma.expenseCategory.findMany({
      where: { organizationId, isActive: true },
      orderBy: [{ isSystemDefault: 'desc' }, { name: 'asc' }],
    });
  }

  async createCategory(
    context: FullTenantContext,
    dto: CreateExpenseCategoryDto,
  ) {
    const code = dto.code.trim().toUpperCase().replace(/\s+/g, '_');
    if (dto.ledgerAccountId) {
      const ledger = await this.prisma.ledgerAccount.findFirst({
        where: {
          id: dto.ledgerAccountId,
          organizationId: context.organizationId,
          isActive: true,
        },
        select: { id: true },
      });
      if (!ledger) {
        throw new BadRequestException('Referenced ledger account not found');
      }
    }

    const created = await this.prisma.expenseCategory.create({
      data: {
        organizationId: context.organizationId,
        code,
        name: dto.name.trim(),
        ledgerAccountId: dto.ledgerAccountId ?? null,
        isSystemDefault: false,
      },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId: context.activeBranchId,
      actorUserId: context.userId,
      action: 'accounting.expense_category.created',
      entityType: 'ExpenseCategory',
      entityId: created.id,
      metadata: { code: created.code, name: created.name },
    });

    return created;
  }

  async createExpense(context: FullTenantContext, dto: CreateShopExpenseDto) {
    const branchId = this.requireBranchId(context);
    const amount = toDecimal(dto.amount);
    if (amount.lte(0)) {
      throw new BadRequestException('Expense amount must be greater than zero');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.shopExpense.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: { category: true },
      });
      if (existing) return existing;
    }

    const category = await this.prisma.expenseCategory.findFirst({
      where: {
        id: dto.categoryId,
        organizationId: context.organizationId,
        isActive: true,
      },
    });
    if (!category) {
      throw new NotFoundException('Expense category not found');
    }

    if (dto.receiptDocumentId) {
      const doc = await this.prisma.document.findFirst({
        where: {
          id: dto.receiptDocumentId,
          organizationId: context.organizationId,
          status: { notIn: ['DELETED', 'DELETION_PENDING'] },
        },
        select: { id: true },
      });
      if (!doc) {
        throw new BadRequestException(
          'Referenced receipt document does not exist in this organization',
        );
      }
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const expenseNumber = await nextAccountingSequence(
        tx,
        context.organizationId,
        `EXP:${branchId}`,
        'EXP',
      );
      return tx.shopExpense.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          expenseNumber,
          categoryId: category.id,
          amount,
          expenseDate: parseDateOnly(dto.expenseDate),
          payee: dto.payee.trim(),
          paymentMethod: dto.paymentMethod,
          paymentAccountId: dto.paymentAccountId ?? null,
          description: dto.description.trim(),
          referenceNumber: dto.referenceNumber?.trim() ?? null,
          receiptDocumentId: dto.receiptDocumentId ?? null,
          notes: dto.notes?.trim() ?? null,
          approvalStatus: 'PENDING',
          idempotencyKey: dto.idempotencyKey ?? null,
          createdById: context.userId,
        },
        include: { category: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'accounting.shop_expense.created',
      entityType: 'ShopExpense',
      entityId: created.id,
      metadata: {
        expenseNumber: created.expenseNumber,
        amount: toNum(created.amount),
        category: category.name,
      },
    });

    return created;
  }

  async approveOrRejectExpense(
    context: FullTenantContext,
    expenseId: string,
    dto: ApproveRejectExpenseDto,
  ) {
    const branchId = this.requireBranchId(context);
    const expense = await this.prisma.shopExpense.findFirst({
      where: {
        id: expenseId,
        organizationId: context.organizationId,
        branchId,
      },
    });
    if (!expense) {
      throw new NotFoundException('Shop expense not found in active branch');
    }
    if (expense.approvalStatus !== 'PENDING') {
      throw new BadRequestException(
        `Expense ${expense.expenseNumber} is already ${expense.approvalStatus}`,
      );
    }
    if (
      dto.approved &&
      expense.createdById === context.userId &&
      !context.isOwner
    ) {
      throw new ForbiddenException(
        'Separation of duties: expense creators cannot self-approve their own expenses',
      );
    }
    if (!dto.approved && !dto.rejectionReason?.trim()) {
      throw new BadRequestException(
        'Rejection reason is required when rejecting an expense',
      );
    }

    const updated = await this.prisma.shopExpense.update({
      where: { id: expense.id },
      data: {
        approvalStatus: dto.approved ? 'APPROVED' : 'REJECTED',
        approvedById: context.userId,
        approvedAt: new Date(),
        rejectionReason: dto.approved ? null : dto.rejectionReason!.trim(),
      },
      include: { category: true },
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: dto.approved
        ? 'accounting.shop_expense.approved'
        : 'accounting.shop_expense.rejected',
      entityType: 'ShopExpense',
      entityId: updated.id,
      metadata: {
        expenseNumber: updated.expenseNumber,
        rejectionReason: updated.rejectionReason,
      },
    });

    return updated;
  }

  async payExpense(context: FullTenantContext, expenseId: string) {
    const branchId = this.requireBranchId(context);

    const paid = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM shop_expenses WHERE id = ${expenseId}::uuid AND organization_id = ${context.organizationId}::uuid FOR UPDATE`;
      const expense = await tx.shopExpense.findFirst({
        where: {
          id: expenseId,
          organizationId: context.organizationId,
          branchId,
        },
        include: { category: true },
      });
      if (!expense) {
        throw new NotFoundException('Shop expense not found in active branch');
      }
      if (expense.approvalStatus === 'PAID') {
        throw new BadRequestException('Expense has already been paid');
      }
      if (expense.approvalStatus !== 'APPROVED') {
        throw new BadRequestException(
          `Expense must be APPROVED before payment (current: ${expense.approvalStatus})`,
        );
      }

      const amount = toDecimal(expense.amount);
      const expenseLedger = expense.category.ledgerAccountId
        ? await tx.ledgerAccount.findFirst({
            where: {
              id: expense.category.ledgerAccountId,
              organizationId: context.organizationId,
              isActive: true,
            },
          })
        : await this.coaService.resolveSystemLedgerTx(
            tx,
            context.organizationId,
            SYSTEM_LEDGER_CODES.SHOP_EXPENSES,
          );

      if (!expenseLedger) {
        throw new BadRequestException('Expense ledger account not found');
      }

      let creditLedgerId: string;
      if (expense.paymentMethod === 'PETTY_CASH') {
        await tx.$executeRaw`SELECT id FROM petty_cash_funds WHERE organization_id = ${context.organizationId}::uuid AND branch_id = ${branchId}::uuid FOR UPDATE`;
        const fund = await tx.pettyCashFund.findUnique({
          where: {
            organizationId_branchId: {
              organizationId: context.organizationId,
              branchId,
            },
          },
        });
        if (!fund) {
          throw new BadRequestException(
            'Branch petty cash fund does not exist',
          );
        }
        const cur = toDecimal(fund.currentBalance);
        if (cur.lt(amount)) {
          throw new BadRequestException(
            `Insufficient petty cash balance (available: ${cur.toFixed(2)})`,
          );
        }
        const newBal = cur.minus(amount);
        await tx.pettyCashFund.update({
          where: { id: fund.id },
          data: { currentBalance: newBal },
        });
        await tx.pettyCashTransaction.create({
          data: {
            organizationId: context.organizationId,
            branchId,
            fundId: fund.id,
            txnType: 'EXPENSE',
            amount,
            balanceAfter: newBal,
            txnDate: expense.expenseDate,
            payee: expense.payee,
            categoryName: expense.category.name,
            expenseAccountId: expenseLedger.id,
            description: `Shop Expense ${expense.expenseNumber}: ${expense.description}`,
            receiptDocumentId: expense.receiptDocumentId,
            createdById: context.userId,
            approvedById: expense.approvedById ?? context.userId,
          },
        });
        creditLedgerId = fund.ledgerAccountId;
      } else if (expense.paymentAccountId) {
        const payAcc = await tx.ledgerAccount.findFirst({
          where: {
            id: expense.paymentAccountId,
            organizationId: context.organizationId,
            isActive: true,
          },
        });
        if (!payAcc) {
          throw new BadRequestException('Payment ledger account not found');
        }
        creditLedgerId = payAcc.id;
      } else {
        const sysCode =
          expense.paymentMethod === 'CASH'
            ? SYSTEM_LEDGER_CODES.CASH_IN_HAND
            : SYSTEM_LEDGER_CODES.BANK_DEFAULT;
        const acc = await this.coaService.resolveSystemLedgerTx(
          tx,
          context.organizationId,
          sysCode,
        );
        creditLedgerId = acc.id;
      }

      const voucher = await this.postingService.postVoucherTx(tx, {
        organizationId: context.organizationId,
        branchId,
        actorUserId: context.userId,
        voucherType: 'PAYMENT',
        voucherDate: expense.expenseDate,
        referenceNumber: expense.expenseNumber,
        narration: `Shop Expense ${expense.expenseNumber} (${expense.category.name}) - ${expense.payee}`,
        lines: [
          {
            ledgerAccountId: expenseLedger.id,
            debitAmount: amount,
            creditAmount: 0,
            narration: expense.description,
          },
          {
            ledgerAccountId: creditLedgerId,
            debitAmount: 0,
            creditAmount: amount,
            narration: `Paid via ${expense.paymentMethod}`,
          },
        ],
        sourceModule: 'SHOP_EXPENSES',
        sourceRecordId: expense.id,
        sourceEvent: 'SHOP_EXPENSE_PAID',
        idempotencyKey: `SHOP_EXP:${expense.id}`,
      });

      return tx.shopExpense.update({
        where: { id: expense.id },
        data: {
          approvalStatus: 'PAID',
          voucherId: voucher.id,
          paidById: context.userId,
          paidAt: new Date(),
        },
        include: { category: true },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'accounting.shop_expense.paid',
      entityType: 'ShopExpense',
      entityId: paid.id,
      metadata: {
        expenseNumber: paid.expenseNumber,
        amount: toNum(paid.amount),
        voucherId: paid.voucherId,
      },
    });

    return paid;
  }

  async listExpenses(
    context: FullTenantContext,
    query: {
      status?: ExpenseApprovalStatus;
      categoryId?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const branchId = this.requireBranchId(context);
    const page = Math.max(1, Number(query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit ?? 20)));
    const where: Prisma.ShopExpenseWhereInput = {
      organizationId: context.organizationId,
      branchId,
      ...(query.status ? { approvalStatus: query.status } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    };

    const [items, total] = await Promise.all([
      this.prisma.shopExpense.findMany({
        where,
        include: { category: true },
        orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.shopExpense.count({ where }),
    ]);

    return {
      items: items.map((e) => ({ ...e, amount: toNum(e.amount) })),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getExpenseSummary(context: FullTenantContext) {
    const branchIds =
      context.isOwner || context.isSuperAdmin
        ? null
        : context.authorizedBranchIds;

    const paidExpenses = await this.prisma.shopExpense.findMany({
      where: {
        organizationId: context.organizationId,
        ...(branchIds ? { branchId: { in: branchIds } } : {}),
        approvalStatus: 'PAID',
      },
      include: { category: { select: { id: true, name: true, code: true } } },
    });

    let totalPaid = 0;
    const byCategoryMap = new Map<
      string,
      {
        categoryId: string;
        categoryName: string;
        count: number;
        amount: number;
      }
    >();
    const byBranchMap = new Map<
      string,
      { branchId: string; count: number; amount: number }
    >();

    for (const e of paidExpenses) {
      const amt = toNum(e.amount);
      totalPaid = Number((totalPaid + amt).toFixed(2));
      const cat = byCategoryMap.get(e.categoryId) ?? {
        categoryId: e.categoryId,
        categoryName: e.category.name,
        count: 0,
        amount: 0,
      };
      cat.count += 1;
      cat.amount = Number((cat.amount + amt).toFixed(2));
      byCategoryMap.set(e.categoryId, cat);

      const br = byBranchMap.get(e.branchId) ?? {
        branchId: e.branchId,
        count: 0,
        amount: 0,
      };
      br.count += 1;
      br.amount = Number((br.amount + amt).toFixed(2));
      byBranchMap.set(e.branchId, br);
    }

    return {
      totalPaidExpenses: totalPaid,
      paidCount: paidExpenses.length,
      byCategory: Array.from(byCategoryMap.values()),
      byBranch: Array.from(byBranchMap.values()),
    };
  }
}
