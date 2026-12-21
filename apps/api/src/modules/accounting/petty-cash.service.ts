import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { FullTenantContext } from '../../common/decorators/security.decorators';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  parseDateOnly,
  SYSTEM_LEDGER_CODES,
  toDecimal,
  toNum,
} from './accounting-helpers';
import { AccountingPostingService } from './accounting-posting.service';
import { ChartOfAccountsService } from './chart-of-accounts.service';
import {
  CreatePettyCashFundDto,
  ReconcilePettyCashDto,
  RecordPettyCashExpenseDto,
  ReplenishPettyCashDto,
} from './dto/petty-cash-expense.dto';

@Injectable()
export class PettyCashService {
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

  private async validateReceiptDocumentTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    receiptDocumentId?: string,
  ) {
    if (!receiptDocumentId) return;
    const doc = await tx.document.findFirst({
      where: {
        id: receiptDocumentId,
        organizationId,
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

  async createOrGetFund(
    context: FullTenantContext,
    dto: CreatePettyCashFundDto,
  ) {
    const branchId = this.requireBranchId(context);
    const existing = await this.prisma.pettyCashFund.findUnique({
      where: {
        organizationId_branchId: {
          organizationId: context.organizationId,
          branchId,
        },
      },
    });
    if (existing) return existing;

    const opening = toDecimal(dto.openingBalance ?? 0);
    if (opening.lt(0)) {
      throw new BadRequestException('Opening balance cannot be negative');
    }

    const fund = await this.prisma.$transaction(async (tx) => {
      const pettyCashLedger = await this.coaService.resolveSystemLedgerTx(
        tx,
        context.organizationId,
        SYSTEM_LEDGER_CODES.PETTY_CASH,
      );

      const created = await tx.pettyCashFund.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          name: dto.name?.trim() || 'Branch Petty Cash',
          ledgerAccountId: pettyCashLedger.id,
          openingBalance: opening,
          currentBalance: opening,
          createdById: context.userId,
        },
      });

      if (opening.gt(0)) {
        const sourceLedger = dto.sourceAccountId
          ? await tx.ledgerAccount.findFirst({
              where: {
                id: dto.sourceAccountId,
                organizationId: context.organizationId,
                isActive: true,
              },
            })
          : await this.coaService.resolveSystemLedgerTx(
              tx,
              context.organizationId,
              SYSTEM_LEDGER_CODES.CASH_IN_HAND,
            );

        if (!sourceLedger) {
          throw new BadRequestException('Source account not found');
        }

        const voucher = await this.postingService.postVoucherTx(tx, {
          organizationId: context.organizationId,
          branchId,
          actorUserId: context.userId,
          voucherType: 'CONTRA',
          voucherDate: new Date(),
          narration: `Opening petty cash fund for branch`,
          lines: [
            {
              ledgerAccountId: pettyCashLedger.id,
              debitAmount: opening,
              creditAmount: 0,
              narration: 'Petty cash opening balance',
            },
            {
              ledgerAccountId: sourceLedger.id,
              debitAmount: 0,
              creditAmount: opening,
              narration: 'Transfer to petty cash fund',
            },
          ],
          sourceModule: 'PETTY_CASH',
          sourceRecordId: created.id,
          sourceEvent: 'PETTY_CASH_OPENED',
          idempotencyKey: `PETTY_OPEN:${created.id}`,
        });

        await tx.pettyCashTransaction.create({
          data: {
            organizationId: context.organizationId,
            branchId,
            fundId: created.id,
            txnType: 'OPENING',
            amount: opening,
            balanceAfter: opening,
            txnDate: parseDateOnly(new Date()),
            sourceAccountId: sourceLedger.id,
            description: 'Initial petty cash opening balance',
            voucherId: voucher.id,
            createdById: context.userId,
            approvedById: context.userId,
          },
        });
      }

      return created;
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'accounting.petty_cash.fund_created',
      entityType: 'PettyCashFund',
      entityId: fund.id,
      metadata: { openingBalance: toNum(fund.openingBalance) },
    });

    return fund;
  }

  async getFundSummary(context: FullTenantContext) {
    const branchId = this.requireBranchId(context);
    const fund = await this.prisma.pettyCashFund.findUnique({
      where: {
        organizationId_branchId: {
          organizationId: context.organizationId,
          branchId,
        },
      },
      include: {
        transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
        reconciliations: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!fund) {
      return {
        fund: null,
        transactions: [],
        reconciliations: [],
      };
    }
    return {
      fund: {
        ...fund,
        openingBalance: toNum(fund.openingBalance),
        currentBalance: toNum(fund.currentBalance),
      },
      transactions: fund.transactions.map((t) => ({
        ...t,
        amount: toNum(t.amount),
        balanceAfter: toNum(t.balanceAfter),
      })),
      reconciliations: fund.reconciliations.map((r) => ({
        ...r,
        systemBalance: toNum(r.systemBalance),
        physicalCount: toNum(r.physicalCount),
        differenceAmount: toNum(r.differenceAmount),
      })),
    };
  }

  async replenishFund(
    context: FullTenantContext,
    fundId: string,
    dto: ReplenishPettyCashDto,
  ) {
    const branchId = this.requireBranchId(context);
    const amount = toDecimal(dto.amount);
    if (amount.lte(0)) {
      throw new BadRequestException(
        'Replenishment amount must be greater than zero',
      );
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.pettyCashTransaction.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
      });
      if (existing) return existing;
    }

    const txn = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM petty_cash_funds WHERE id = ${fundId}::uuid AND organization_id = ${context.organizationId}::uuid FOR UPDATE`;
      const fund = await tx.pettyCashFund.findFirst({
        where: {
          id: fundId,
          organizationId: context.organizationId,
          branchId,
        },
      });
      if (!fund) {
        throw new NotFoundException(
          'Petty cash fund not found in active branch',
        );
      }

      const sourceLedger = dto.sourceAccountId
        ? await tx.ledgerAccount.findFirst({
            where: {
              id: dto.sourceAccountId,
              organizationId: context.organizationId,
              isActive: true,
            },
          })
        : await this.coaService.resolveSystemLedgerTx(
            tx,
            context.organizationId,
            SYSTEM_LEDGER_CODES.BANK_DEFAULT,
          );

      if (!sourceLedger) {
        throw new BadRequestException('Source ledger account not found');
      }

      const newBalance = toDecimal(fund.currentBalance).plus(amount);
      const txnDate = dto.txnDate
        ? parseDateOnly(dto.txnDate)
        : parseDateOnly(new Date());

      const createdTxn = await tx.pettyCashTransaction.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          fundId: fund.id,
          txnType: 'REPLENISHMENT',
          amount,
          balanceAfter: newBalance,
          txnDate,
          sourceAccountId: sourceLedger.id,
          description: dto.description.trim(),
          idempotencyKey: dto.idempotencyKey ?? null,
          createdById: context.userId,
          approvedById: context.userId,
        },
      });

      const voucher = await this.postingService.postVoucherTx(tx, {
        organizationId: context.organizationId,
        branchId,
        actorUserId: context.userId,
        voucherType: 'CONTRA',
        voucherDate: txnDate,
        narration: `Petty cash replenishment: ${dto.description.trim()}`,
        lines: [
          {
            ledgerAccountId: fund.ledgerAccountId,
            debitAmount: amount,
            creditAmount: 0,
            narration: `Replenish ${fund.name}`,
          },
          {
            ledgerAccountId: sourceLedger.id,
            debitAmount: 0,
            creditAmount: amount,
            narration: `Transfer from ${sourceLedger.name}`,
          },
        ],
        sourceModule: 'PETTY_CASH',
        sourceRecordId: createdTxn.id,
        sourceEvent: 'PETTY_CASH_REPLENISHED',
        idempotencyKey: `PETTY_REPLENISH:${createdTxn.id}`,
      });

      await tx.pettyCashFund.update({
        where: { id: fund.id },
        data: { currentBalance: newBalance },
      });

      return tx.pettyCashTransaction.update({
        where: { id: createdTxn.id },
        data: { voucherId: voucher.id },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'accounting.petty_cash.replenished',
      entityType: 'PettyCashTransaction',
      entityId: txn.id,
      metadata: { fundId, amount: toNum(txn.amount) },
    });

    return txn;
  }

  async recordExpense(
    context: FullTenantContext,
    fundId: string,
    dto: RecordPettyCashExpenseDto,
  ) {
    const branchId = this.requireBranchId(context);
    const amount = toDecimal(dto.amount);
    if (amount.lte(0)) {
      throw new BadRequestException('Expense amount must be greater than zero');
    }

    if (dto.idempotencyKey) {
      const existing = await this.prisma.pettyCashTransaction.findFirst({
        where: {
          organizationId: context.organizationId,
          idempotencyKey: dto.idempotencyKey,
        },
      });
      if (existing) return existing;
    }

    const txn = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM petty_cash_funds WHERE id = ${fundId}::uuid AND organization_id = ${context.organizationId}::uuid FOR UPDATE`;
      const fund = await tx.pettyCashFund.findFirst({
        where: {
          id: fundId,
          organizationId: context.organizationId,
          branchId,
        },
      });
      if (!fund) {
        throw new NotFoundException(
          'Petty cash fund not found in active branch',
        );
      }

      const currentBal = toDecimal(fund.currentBalance);
      if (currentBal.lt(amount)) {
        throw new BadRequestException(
          `Insufficient petty cash balance (available: ${currentBal.toFixed(2)}, requested: ${amount.toFixed(2)})`,
        );
      }

      await this.validateReceiptDocumentTx(
        tx,
        context.organizationId,
        dto.receiptDocumentId,
      );

      const expenseLedger = dto.expenseAccountId
        ? await tx.ledgerAccount.findFirst({
            where: {
              id: dto.expenseAccountId,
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

      const newBalance = currentBal.minus(amount);
      const txnDate = dto.txnDate
        ? parseDateOnly(dto.txnDate)
        : parseDateOnly(new Date());

      const createdTxn = await tx.pettyCashTransaction.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          fundId: fund.id,
          txnType: 'EXPENSE',
          amount,
          balanceAfter: newBalance,
          txnDate,
          payee: dto.payee?.trim() ?? null,
          categoryName: dto.categoryName?.trim() ?? null,
          expenseAccountId: expenseLedger.id,
          description: dto.description.trim(),
          notes: dto.notes?.trim() ?? null,
          receiptDocumentId: dto.receiptDocumentId ?? null,
          idempotencyKey: dto.idempotencyKey ?? null,
          createdById: context.userId,
          approvedById: context.userId,
        },
      });

      const voucher = await this.postingService.postVoucherTx(tx, {
        organizationId: context.organizationId,
        branchId,
        actorUserId: context.userId,
        voucherType: 'PAYMENT',
        voucherDate: txnDate,
        narration: `Petty cash expense: ${dto.description.trim()}`,
        lines: [
          {
            ledgerAccountId: expenseLedger.id,
            debitAmount: amount,
            creditAmount: 0,
            narration: dto.description.trim(),
          },
          {
            ledgerAccountId: fund.ledgerAccountId,
            debitAmount: 0,
            creditAmount: amount,
            narration: `Paid from ${fund.name}`,
          },
        ],
        sourceModule: 'PETTY_CASH',
        sourceRecordId: createdTxn.id,
        sourceEvent: 'PETTY_CASH_EXPENSE',
        idempotencyKey: `PETTY_EXP:${createdTxn.id}`,
      });

      await tx.pettyCashFund.update({
        where: { id: fund.id },
        data: { currentBalance: newBalance },
      });

      return tx.pettyCashTransaction.update({
        where: { id: createdTxn.id },
        data: { voucherId: voucher.id },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'accounting.petty_cash.expense_recorded',
      entityType: 'PettyCashTransaction',
      entityId: txn.id,
      metadata: { fundId, amount: toNum(txn.amount) },
    });

    return txn;
  }

  async reconcileFund(
    context: FullTenantContext,
    fundId: string,
    dto: ReconcilePettyCashDto,
  ) {
    const branchId = this.requireBranchId(context);
    const physicalCount = toDecimal(dto.physicalCount);
    if (physicalCount.lt(0)) {
      throw new BadRequestException('Physical count cannot be negative');
    }

    const rec = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT id FROM petty_cash_funds WHERE id = ${fundId}::uuid AND organization_id = ${context.organizationId}::uuid FOR UPDATE`;
      const fund = await tx.pettyCashFund.findFirst({
        where: {
          id: fundId,
          organizationId: context.organizationId,
          branchId,
        },
      });
      if (!fund) {
        throw new NotFoundException(
          'Petty cash fund not found in active branch',
        );
      }

      const systemBalance = toDecimal(fund.currentBalance);
      const difference = physicalCount.minus(systemBalance);
      const recDate = dto.reconciliationDate
        ? parseDateOnly(dto.reconciliationDate)
        : parseDateOnly(new Date());

      let voucherId: string | null = null;
      if (!difference.eq(0)) {
        const shortExcessLedger = await this.coaService.resolveSystemLedgerTx(
          tx,
          context.organizationId,
          SYSTEM_LEDGER_CODES.CASH_SHORT_EXCESS,
        );
        const absDiff = difference.abs();
        const isShortage = difference.lt(0);

        const createdAdjTxn = await tx.pettyCashTransaction.create({
          data: {
            organizationId: context.organizationId,
            branchId,
            fundId: fund.id,
            txnType: isShortage ? 'SHORTAGE_ADJUSTMENT' : 'EXCESS_ADJUSTMENT',
            amount: absDiff,
            balanceAfter: physicalCount,
            txnDate: recDate,
            description: `Physical reconciliation ${isShortage ? 'shortage' : 'excess'}: ${dto.explanation.trim()}`,
            createdById: context.userId,
            approvedById: context.userId,
          },
        });

        const voucher = await this.postingService.postVoucherTx(tx, {
          organizationId: context.organizationId,
          branchId,
          actorUserId: context.userId,
          voucherType: 'JOURNAL',
          voucherDate: recDate,
          narration: `Petty cash reconciliation adjustment: ${dto.explanation.trim()}`,
          lines: isShortage
            ? [
                {
                  ledgerAccountId: shortExcessLedger.id,
                  debitAmount: absDiff,
                  creditAmount: 0,
                  narration: 'Petty cash shortage',
                },
                {
                  ledgerAccountId: fund.ledgerAccountId,
                  debitAmount: 0,
                  creditAmount: absDiff,
                  narration: 'Petty cash shortage adjustment',
                },
              ]
            : [
                {
                  ledgerAccountId: fund.ledgerAccountId,
                  debitAmount: absDiff,
                  creditAmount: 0,
                  narration: 'Petty cash excess',
                },
                {
                  ledgerAccountId: shortExcessLedger.id,
                  debitAmount: 0,
                  creditAmount: absDiff,
                  narration: 'Petty cash excess adjustment',
                },
              ],
          sourceModule: 'PETTY_CASH',
          sourceRecordId: createdAdjTxn.id,
          sourceEvent: 'PETTY_CASH_RECONCILED',
          idempotencyKey: `PETTY_RECON:${createdAdjTxn.id}`,
        });
        voucherId = voucher.id;

        await tx.pettyCashTransaction.update({
          where: { id: createdAdjTxn.id },
          data: { voucherId },
        });
        await tx.pettyCashFund.update({
          where: { id: fund.id },
          data: { currentBalance: physicalCount },
        });
      }

      return tx.pettyCashReconciliation.create({
        data: {
          organizationId: context.organizationId,
          branchId,
          fundId: fund.id,
          reconciliationDate: recDate,
          systemBalance,
          physicalCount,
          differenceAmount: difference,
          explanation: dto.explanation.trim(),
          voucherId,
          reconciledById: context.userId,
          approvedById: context.userId,
        },
      });
    });

    await this.auditService.log({
      organizationId: context.organizationId,
      branchId,
      actorUserId: context.userId,
      action: 'accounting.petty_cash.reconciled',
      entityType: 'PettyCashReconciliation',
      entityId: rec.id,
      metadata: {
        fundId,
        systemBalance: toNum(rec.systemBalance),
        physicalCount: toNum(rec.physicalCount),
        differenceAmount: toNum(rec.differenceAmount),
      },
    });

    return rec;
  }
}
