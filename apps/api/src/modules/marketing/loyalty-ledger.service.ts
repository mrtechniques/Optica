import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { LoyaltyLedgerType, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';

export interface PostLedgerInput {
  organizationId: string;
  customerId: string;
  branchId?: string | null;
  transactionType: LoyaltyLedgerType;
  pointsCredited?: number;
  pointsDebited?: number;
  referenceType?: string;
  referenceId?: string;
  idempotencyKey: string;
  reversalOfEntryId?: string;
  expiresAt?: Date | null;
  description?: string;
  createdById?: string | null;
  allowDebtOnReversal?: boolean;
}

@Injectable()
export class LoyaltyLedgerService {
  constructor(private readonly prisma: PrismaService) {}

  async getOrCreateAccountInTx(
    tx: Prisma.TransactionClient,
    organizationId: string,
    customerId: string,
  ) {
    const existing = await tx.loyaltyAccount.findUnique({
      where: { customerId },
    });
    if (existing) {
      if (existing.organizationId !== organizationId) {
        throw new BadRequestException(
          'Customer loyalty account belongs to a different organization',
        );
      }
      return existing;
    }

    const customer = await tx.customer.findFirst({
      where: { id: customerId, organizationId },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Customer not found in organization');
    }

    const accountNumber = `LOY-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
    return tx.loyaltyAccount.create({
      data: {
        organizationId,
        customerId,
        accountNumber,
        status: 'ACTIVE',
      },
    });
  }

  async postEntry(input: PostLedgerInput) {
    return this.prisma.$transaction((tx) => this.postEntryInTx(tx, input));
  }

  async postEntryInTx(tx: Prisma.TransactionClient, input: PostLedgerInput) {
    const existingEntry = await tx.loyaltyLedgerEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existingEntry) {
      const account = await tx.loyaltyAccount.findUnique({
        where: { id: existingEntry.accountId },
      });
      return { entry: existingEntry, account, duplicate: true };
    }

    const credited = Math.max(0, Math.floor(input.pointsCredited ?? 0));
    const debited = Math.max(0, Math.floor(input.pointsDebited ?? 0));
    if (credited === 0 && debited === 0) {
      throw new BadRequestException('Ledger entry must credit or debit points');
    }

    const account = await this.getOrCreateAccountInTx(
      tx,
      input.organizationId,
      input.customerId,
    );

    // Acquire row-level lock on LoyaltyAccount for atomic concurrency safety
    await tx.$queryRaw`SELECT id FROM loyalty_accounts WHERE id = ${account.id}::uuid FOR UPDATE`;

    const lockedAccount = await tx.loyaltyAccount.findUniqueOrThrow({
      where: { id: account.id },
    });

    let nextBalance = lockedAccount.pointsBalance;
    let nextDebt = lockedAccount.pointsDebt;

    if (credited > 0) {
      if (nextDebt > 0) {
        const offset = Math.min(nextDebt, credited);
        nextDebt -= offset;
        nextBalance += credited - offset;
      } else {
        nextBalance += credited;
      }
    }

    if (debited > 0) {
      if (nextBalance >= debited) {
        nextBalance -= debited;
      } else if (input.allowDebtOnReversal) {
        const shortfall = debited - nextBalance;
        nextBalance = 0;
        nextDebt += shortfall;
      } else {
        throw new BadRequestException(
          `Insufficient loyalty points balance (${lockedAccount.pointsBalance} available, ${debited} required)`,
        );
      }
    }

    const entry = await tx.loyaltyLedgerEntry.create({
      data: {
        organizationId: input.organizationId,
        accountId: lockedAccount.id,
        customerId: input.customerId,
        branchId: input.branchId ?? null,
        transactionType: input.transactionType,
        pointsCredited: credited,
        pointsDebited: debited,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        idempotencyKey: input.idempotencyKey,
        reversalOfEntryId: input.reversalOfEntryId ?? null,
        expiresAt: input.expiresAt ?? null,
        description: input.description ?? null,
        createdById: input.createdById ?? null,
      },
    });

    const updatedAccount = await tx.loyaltyAccount.update({
      where: { id: lockedAccount.id },
      data: {
        pointsBalance: nextBalance,
        pointsDebt: nextDebt,
        lifetimeEarned: { increment: credited },
        lifetimeRedeemed: {
          increment: input.transactionType === 'REDEMPTION' ? debited : 0,
        },
      },
    });

    return { entry, account: updatedAccount, duplicate: false };
  }

  async reconcileAccount(organizationId: string, accountId: string) {
    const account = await this.prisma.loyaltyAccount.findFirst({
      where: { id: accountId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Loyalty account not found');
    }

    const agg = await this.prisma.loyaltyLedgerEntry.aggregate({
      where: { accountId: account.id, organizationId },
      _sum: {
        pointsCredited: true,
        pointsDebited: true,
      },
    });

    const totalCredited = agg._sum.pointsCredited ?? 0;
    const totalDebited = agg._sum.pointsDebited ?? 0;
    const netLedger = totalCredited - totalDebited;
    const projectedNet = account.pointsBalance - account.pointsDebt;

    return {
      accountId: account.id,
      accountNumber: account.accountNumber,
      totalCredited,
      totalDebited,
      netLedger,
      cachedBalance: account.pointsBalance,
      cachedDebt: account.pointsDebt,
      projectedNet,
      isConsistent: netLedger === projectedNet,
      discrepancy: netLedger - projectedNet,
    };
  }
}
