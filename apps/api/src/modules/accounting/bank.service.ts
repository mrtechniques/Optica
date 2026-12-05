import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { AuditService } from '../../core/audit/audit.service';
import {
  CreateBankAccountDto,
  CreateBankReconciliationDto,
  CreateBankTransactionDto,
} from './dto/accounting.dto';
import {
  parseDateOnly,
  SYSTEM_LEDGER_CODES,
  toDecimal,
  toNum,
} from './accounting-helpers';

@Injectable()
export class BankService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listBankAccounts(organizationId: string) {
    const accounts = await this.prisma.bankAccount.findMany({
      where: { organizationId },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        ledgerAccount: { select: { id: true, code: true, name: true } },
        _count: { select: { transactions: true, reconciliations: true } },
      },
      orderBy: { accountName: 'asc' },
    });
    return accounts;
  }

  async createBankAccount(
    organizationId: string,
    actorUserId: string,
    dto: CreateBankAccountDto,
  ) {
    const existing = await this.prisma.bankAccount.findUnique({
      where: {
        organizationId_accountNumber: {
          organizationId,
          accountNumber: dto.accountNumber.trim(),
        },
      },
    });
    if (existing) {
      throw new ConflictException(
        `Bank account number ${dto.accountNumber} already exists.`,
      );
    }

    let ledgerAccountId = dto.ledgerAccountId;
    if (!ledgerAccountId) {
      const defaultBank = await this.prisma.ledgerAccount.findFirst({
        where: {
          organizationId,
          systemCode: SYSTEM_LEDGER_CODES.BANK_DEFAULT,
        },
      });
      if (!defaultBank) {
        throw new BadRequestException(
          'No ledger account specified and default bank ledger is missing. Run accounting setup first.',
        );
      }
      ledgerAccountId = defaultBank.id;
    } else {
      const ledger = await this.prisma.ledgerAccount.findFirst({
        where: { id: ledgerAccountId, organizationId },
      });
      if (!ledger) {
        throw new NotFoundException('Linked ledger account not found.');
      }
    }

    const account = await this.prisma.bankAccount.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        ledgerAccountId,
        accountName: dto.accountName.trim(),
        bankName: dto.bankName.trim(),
        accountNumber: dto.accountNumber.trim(),
        ifscCode: dto.ifscCode?.trim() ?? null,
        isActive: true,
      },
      include: {
        branch: { select: { id: true, code: true, name: true } },
        ledgerAccount: { select: { id: true, code: true, name: true } },
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.bank_account.created',
      entityType: 'BankAccount',
      entityId: account.id,
      metadata: {
        accountName: account.accountName,
        bankName: account.bankName,
      },
    });

    return account;
  }

  async listBankTransactions(organizationId: string, bankAccountId: string) {
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: bankAccountId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Bank account not found.');
    }

    const txns = await this.prisma.bankTransaction.findMany({
      where: { organizationId, bankAccountId },
      orderBy: [{ transactionDate: 'desc' }, { createdAt: 'desc' }],
      take: 300,
    });

    return txns.map((t) => ({
      ...t,
      depositAmount: toNum(t.depositAmount),
      withdrawalAmount: toNum(t.withdrawalAmount),
    }));
  }

  async addBankTransaction(
    organizationId: string,
    actorUserId: string,
    bankAccountId: string,
    dto: CreateBankTransactionDto,
  ) {
    const account = await this.prisma.bankAccount.findFirst({
      where: { id: bankAccountId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Bank account not found.');
    }

    const deposit = toDecimal(dto.depositAmount ?? 0);
    const withdrawal = toDecimal(dto.withdrawalAmount ?? 0);
    if (deposit.eq(0) && withdrawal.eq(0)) {
      throw new BadRequestException(
        'Either depositAmount or withdrawalAmount must be greater than zero.',
      );
    }
    if (deposit.gt(0) && withdrawal.gt(0)) {
      throw new BadRequestException(
        'A bank transaction cannot have both deposit and withdrawal amounts.',
      );
    }

    const txn = await this.prisma.bankTransaction.create({
      data: {
        organizationId,
        bankAccountId,
        transactionDate: parseDateOnly(dto.transactionDate),
        description: dto.description.trim(),
        referenceNumber: dto.referenceNumber?.trim() ?? null,
        depositAmount: deposit,
        withdrawalAmount: withdrawal,
        isReconciled: false,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.bank_transaction.created',
      entityType: 'BankTransaction',
      entityId: txn.id,
      metadata: {
        bankAccountId,
        depositAmount: toNum(deposit),
        withdrawalAmount: toNum(withdrawal),
      },
    });

    return {
      ...txn,
      depositAmount: toNum(txn.depositAmount),
      withdrawalAmount: toNum(txn.withdrawalAmount),
    };
  }

  async listReconciliations(organizationId: string, bankAccountId?: string) {
    const rows = await this.prisma.bankReconciliation.findMany({
      where: {
        organizationId,
        ...(bankAccountId ? { bankAccountId } : {}),
      },
      include: {
        bankAccount: {
          select: { id: true, accountName: true, bankName: true },
        },
        _count: { select: { lines: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((r) => ({
      ...r,
      statementBalance: toNum(r.statementBalance),
      bookBalance: toNum(r.bookBalance),
    }));
  }

  async reconcileBank(
    organizationId: string,
    actorUserId: string,
    dto: CreateBankReconciliationDto,
  ) {
    const reconciliation = await this.prisma.$transaction(async (tx) => {
      const account = await tx.bankAccount.findFirst({
        where: { id: dto.bankAccountId, organizationId },
      });
      if (!account) {
        throw new NotFoundException('Bank account not found.');
      }

      const txnIds = dto.lines.map((l) => l.bankTransactionId);
      const txns = await tx.bankTransaction.findMany({
        where: {
          organizationId,
          bankAccountId: account.id,
          id: { in: txnIds },
        },
      });
      if (txns.length !== txnIds.length) {
        throw new BadRequestException(
          'One or more bank transactions do not belong to this bank account.',
        );
      }
      const alreadyReconciled = txns.find((t) => t.isReconciled);
      if (alreadyReconciled) {
        throw new ConflictException(
          `Bank transaction "${alreadyReconciled.description}" is already reconciled.`,
        );
      }

      // Compute book balance from posted voucher lines on the linked ledger
      const agg = await tx.accountingVoucherLine.aggregate({
        where: {
          organizationId,
          ledgerAccountId: account.ledgerAccountId,
          voucher: { status: 'POSTED' },
        },
        _sum: { debitAmount: true, creditAmount: true },
      });
      const bookBalance = new Prisma.Decimal(agg._sum.debitAmount ?? 0).minus(
        new Prisma.Decimal(agg._sum.creditAmount ?? 0),
      );

      const rec = await tx.bankReconciliation.create({
        data: {
          organizationId,
          bankAccountId: account.id,
          statementDate: parseDateOnly(dto.statementDate),
          statementBalance: toDecimal(dto.statementBalance),
          bookBalance,
          status: 'COMPLETED',
          lines: {
            create: dto.lines.map((l) => ({
              bankTransactionId: l.bankTransactionId,
              matchedVoucherId: l.matchedVoucherId ?? null,
            })),
          },
        },
        include: {
          lines: true,
        },
      });

      for (const line of dto.lines) {
        await tx.bankTransaction.update({
          where: { id: line.bankTransactionId },
          data: {
            isReconciled: true,
            matchedVoucherId: line.matchedVoucherId ?? null,
          },
        });
      }

      return rec;
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'accounting.bank_reconciliation.completed',
      entityType: 'BankReconciliation',
      entityId: reconciliation.id,
      metadata: {
        bankAccountId: dto.bankAccountId,
        linesCount: dto.lines.length,
        statementBalance: toNum(reconciliation.statementBalance),
      },
    });

    return {
      ...reconciliation,
      statementBalance: toNum(reconciliation.statementBalance),
      bookBalance: toNum(reconciliation.bookBalance),
    };
  }
}
