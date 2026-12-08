import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  ManualLoyaltyAdjustmentDto,
  ReservePointsDto,
  UpsertLoyaltyProgramDto,
} from './dto/marketing.dto';
import { LoyaltyLedgerService } from './loyalty-ledger.service';

@Injectable()
export class LoyaltyProgramService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LoyaltyLedgerService,
  ) {}

  async getProgram(organizationId: string) {
    return this.prisma.loyaltyProgram.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        versions: { orderBy: { versionNumber: 'desc' }, take: 5 },
      },
    });
  }

  async upsertProgram(
    organizationId: string,
    dto: UpsertLoyaltyProgramDto,
    actorId: string,
  ) {
    const existing = await this.prisma.loyaltyProgram.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });

    return this.prisma.$transaction(async (tx) => {
      const program = existing
        ? await tx.loyaltyProgram.update({
            where: { id: existing.id },
            data: {
              name: dto.name.trim(),
              description: dto.description?.trim() ?? null,
              isActive: dto.isActive,
              spendPerPoint: new Prisma.Decimal(dto.spendPerPoint.toFixed(2)),
              pointsPerUnit: dto.pointsPerUnit,
              pointMonetaryValue: new Prisma.Decimal(
                dto.pointMonetaryValue.toFixed(4),
              ),
              minPurchaseAmount: new Prisma.Decimal(
                (dto.minPurchaseAmount ?? 0).toFixed(2),
              ),
              minRedemptionPoints: dto.minRedemptionPoints ?? 100,
              maxRedemptionPercent: new Prisma.Decimal(
                (dto.maxRedemptionPercent ?? 20).toFixed(2),
              ),
              maxPointsPerTx: dto.maxPointsPerTx ?? null,
              expiryDays: dto.expiryDays ?? null,
              earningBasis: dto.earningBasis ?? 'NET_INVOICE',
              eligibleBranchIds: dto.eligibleBranchIds ?? [],
              eligibleCategories: dto.eligibleCategories ?? [],
            },
          })
        : await tx.loyaltyProgram.create({
            data: {
              organizationId,
              name: dto.name.trim(),
              description: dto.description?.trim() ?? null,
              isActive: dto.isActive,
              spendPerPoint: new Prisma.Decimal(dto.spendPerPoint.toFixed(2)),
              pointsPerUnit: dto.pointsPerUnit,
              pointMonetaryValue: new Prisma.Decimal(
                dto.pointMonetaryValue.toFixed(4),
              ),
              minPurchaseAmount: new Prisma.Decimal(
                (dto.minPurchaseAmount ?? 0).toFixed(2),
              ),
              minRedemptionPoints: dto.minRedemptionPoints ?? 100,
              maxRedemptionPercent: new Prisma.Decimal(
                (dto.maxRedemptionPercent ?? 20).toFixed(2),
              ),
              maxPointsPerTx: dto.maxPointsPerTx ?? null,
              expiryDays: dto.expiryDays ?? null,
              earningBasis: dto.earningBasis ?? 'NET_INVOICE',
              eligibleBranchIds: dto.eligibleBranchIds ?? [],
              eligibleCategories: dto.eligibleCategories ?? [],
            },
          });

      const latest = await tx.loyaltyProgramVersion.findFirst({
        where: { programId: program.id },
        orderBy: { versionNumber: 'desc' },
        select: { versionNumber: true },
      });

      const version = await tx.loyaltyProgramVersion.create({
        data: {
          programId: program.id,
          versionNumber: (latest?.versionNumber ?? 0) + 1,
          spendPerPoint: program.spendPerPoint,
          pointsPerUnit: program.pointsPerUnit,
          pointMonetaryValue: program.pointMonetaryValue,
          minRedemptionPoints: program.minRedemptionPoints,
          maxRedemptionPercent: program.maxRedemptionPercent,
          expiryDays: program.expiryDays,
          earningBasis: program.earningBasis,
          createdById: actorId,
        },
      });

      return { program, version };
    });
  }

  calculatePointsForAmount(params: {
    eligibleAmount: Prisma.Decimal;
    spendPerPoint: Prisma.Decimal;
    pointsPerUnit: number;
    minPurchaseAmount: Prisma.Decimal;
    maxPointsPerTx?: number | null;
    tierMultiplier?: Prisma.Decimal;
  }): number {
    if (params.eligibleAmount.lessThan(params.minPurchaseAmount)) {
      return 0;
    }
    if (params.spendPerPoint.lessThanOrEqualTo(0)) {
      return 0;
    }

    const baseUnits = params.eligibleAmount.div(params.spendPerPoint).floor();
    const rawPoints = baseUnits
      .mul(new Prisma.Decimal(params.pointsPerUnit))
      .mul(params.tierMultiplier ?? new Prisma.Decimal('1.00'))
      .floor()
      .toNumber();

    if (params.maxPointsPerTx && params.maxPointsPerTx > 0) {
      return Math.min(rawPoints, params.maxPointsPerTx);
    }
    return Math.max(0, rawPoints);
  }

  async earnPointsForSale(params: {
    organizationId: string;
    customerId: string;
    branchId: string;
    saleId: string;
    eligibleAmount: Prisma.Decimal;
    actorId?: string | null;
  }) {
    const program = await this.prisma.loyaltyProgram.findFirst({
      where: { organizationId: params.organizationId, isActive: true },
    });
    if (!program) {
      return { awarded: false, reason: 'No active loyalty programme' };
    }
    if (
      program.eligibleBranchIds.length > 0 &&
      !program.eligibleBranchIds.includes(params.branchId)
    ) {
      return { awarded: false, reason: 'Branch not eligible' };
    }

    const account = await this.prisma.loyaltyAccount.findUnique({
      where: { customerId: params.customerId },
      include: { tier: true },
    });

    const points = this.calculatePointsForAmount({
      eligibleAmount: params.eligibleAmount,
      spendPerPoint: program.spendPerPoint,
      pointsPerUnit: program.pointsPerUnit,
      minPurchaseAmount: program.minPurchaseAmount,
      maxPointsPerTx: program.maxPointsPerTx,
      tierMultiplier: account?.tier?.earningMultiplier,
    });

    if (points <= 0) {
      return { awarded: false, reason: 'Below earning threshold' };
    }

    const expiresAt = program.expiryDays
      ? new Date(Date.now() + program.expiryDays * 24 * 60 * 60 * 1000)
      : null;

    const posted = await this.ledgerService.postEntry({
      organizationId: params.organizationId,
      customerId: params.customerId,
      branchId: params.branchId,
      transactionType: 'PURCHASE_EARNED',
      pointsCredited: points,
      referenceType: 'SALE',
      referenceId: params.saleId,
      idempotencyKey: `earn_sale_${params.saleId}`,
      expiresAt,
      description: `Earned ${points} pts on sale ${params.saleId}`,
      createdById: params.actorId ?? null,
    });

    return { awarded: !posted.duplicate, points, ...posted };
  }

  async reversePointsForReturn(params: {
    organizationId: string;
    customerId: string;
    branchId: string;
    salesReturnId: string;
    saleId: string;
    returnRatio: Prisma.Decimal;
    actorId?: string | null;
  }) {
    const earnedEntry = await this.prisma.loyaltyLedgerEntry.findUnique({
      where: { idempotencyKey: `earn_sale_${params.saleId}` },
    });
    if (!earnedEntry || earnedEntry.pointsCredited <= 0) {
      return { reversed: false, reason: 'No earned points found for sale' };
    }

    const clampedRatio = params.returnRatio.greaterThan(1)
      ? new Prisma.Decimal('1')
      : params.returnRatio.lessThan(0)
        ? new Prisma.Decimal('0')
        : params.returnRatio;

    const pointsToReverse = Math.max(
      1,
      new Prisma.Decimal(earnedEntry.pointsCredited)
        .mul(clampedRatio)
        .floor()
        .toNumber(),
    );

    const posted = await this.ledgerService.postEntry({
      organizationId: params.organizationId,
      customerId: params.customerId,
      branchId: params.branchId,
      transactionType: 'REFUND_REVERSAL',
      pointsDebited: pointsToReverse,
      referenceType: 'SALES_RETURN',
      referenceId: params.salesReturnId,
      idempotencyKey: `rev_return_${params.salesReturnId}`,
      reversalOfEntryId: earnedEntry.id,
      allowDebtOnReversal: true,
      description: `Reversed ${pointsToReverse} pts for return ${params.salesReturnId}`,
      createdById: params.actorId ?? null,
    });

    return { reversed: !posted.duplicate, pointsToReverse, ...posted };
  }

  async reservePointsForCheckout(
    organizationId: string,
    branchId: string | null,
    dto: ReservePointsDto,
  ) {
    const program = await this.prisma.loyaltyProgram.findFirst({
      where: { organizationId, isActive: true },
    });
    if (!program) {
      throw new BadRequestException('No active loyalty programme configured');
    }

    if (dto.points < program.minRedemptionPoints) {
      throw new BadRequestException(
        `Minimum redemption is ${program.minRedemptionPoints} points`,
      );
    }

    const monetaryValue = new Prisma.Decimal(dto.points)
      .mul(program.pointMonetaryValue)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    const maxAllowedValue = new Prisma.Decimal(
      dto.eligibleInvoiceAmount.toFixed(2),
    )
      .mul(program.maxRedemptionPercent)
      .div(new Prisma.Decimal('100'))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    if (monetaryValue.greaterThan(maxAllowedValue)) {
      throw new BadRequestException(
        `Redemption value (₹${monetaryValue.toFixed(2)}) exceeds maximum allowed (${program.maxRedemptionPercent.toFixed(0)}% = ₹${maxAllowedValue.toFixed(2)})`,
      );
    }

    const idempotencyKey =
      dto.idempotencyKey?.trim() || `res_${organizationId}_${randomUUID()}`;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.loyaltyPointReservation.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return existing;
      }

      const account = await this.ledgerService.getOrCreateAccountInTx(
        tx,
        organizationId,
        dto.customerId,
      );

      await tx.$queryRaw`SELECT id FROM loyalty_accounts WHERE id = ${account.id}::uuid FOR UPDATE`;

      const locked = await tx.loyaltyAccount.findUniqueOrThrow({
        where: { id: account.id },
      });

      const activeReservedAgg = await tx.loyaltyPointReservation.aggregate({
        where: {
          accountId: locked.id,
          status: 'RESERVED',
          expiresAt: { gt: new Date() },
        },
        _sum: { points: true },
      });
      const alreadyReserved = activeReservedAgg._sum.points ?? 0;
      const available = locked.pointsBalance - alreadyReserved;

      if (available < dto.points) {
        throw new ConflictException(
          `Insufficient available points (${available} available, ${dto.points} requested)`,
        );
      }

      return tx.loyaltyPointReservation.create({
        data: {
          organizationId,
          accountId: locked.id,
          branchId,
          points: dto.points,
          monetaryValue,
          status: 'RESERVED',
          referenceId: dto.referenceId ?? null,
          idempotencyKey,
          expiresAt: new Date(Date.now() + 15 * 60 * 1000),
        },
      });
    });
  }

  async consumeReservation(
    organizationId: string,
    reservationId: string,
    saleId: string,
    actorId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const res = await tx.loyaltyPointReservation.findFirst({
        where: { id: reservationId, organizationId },
        include: { account: true },
      });
      if (!res) {
        throw new NotFoundException('Point reservation not found');
      }
      if (res.status === 'CONSUMED') {
        return { reservation: res, alreadyConsumed: true };
      }
      if (res.status !== 'RESERVED' || res.expiresAt <= new Date()) {
        throw new ConflictException(
          `Reservation cannot be consumed (status=${res.status})`,
        );
      }

      await this.ledgerService.postEntryInTx(tx, {
        organizationId,
        customerId: res.account.customerId,
        branchId: res.branchId,
        transactionType: 'REDEMPTION',
        pointsDebited: res.points,
        referenceType: 'SALE',
        referenceId: saleId,
        idempotencyKey: `redeem_res_${res.id}`,
        description: `Redeemed ${res.points} pts (₹${res.monetaryValue.toFixed(2)}) on sale ${saleId}`,
        createdById: actorId,
      });

      const updated = await tx.loyaltyPointReservation.update({
        where: { id: res.id },
        data: { status: 'CONSUMED', referenceId: saleId },
      });

      return { reservation: updated, alreadyConsumed: false };
    });
  }

  async releaseReservation(organizationId: string, reservationId: string) {
    const res = await this.prisma.loyaltyPointReservation.findFirst({
      where: { id: reservationId, organizationId },
    });
    if (!res) {
      throw new NotFoundException('Point reservation not found');
    }
    if (res.status !== 'RESERVED') {
      return res;
    }
    return this.prisma.loyaltyPointReservation.update({
      where: { id: res.id },
      data: { status: 'RELEASED' },
    });
  }

  async manualAdjust(
    organizationId: string,
    dto: ManualLoyaltyAdjustmentDto,
    actorId: string,
  ) {
    if (dto.pointsDelta === 0) {
      throw new BadRequestException('pointsDelta cannot be zero');
    }
    const idempotencyKey =
      dto.idempotencyKey?.trim() || `adj_${organizationId}_${randomUUID()}`;

    return this.ledgerService.postEntry({
      organizationId,
      customerId: dto.customerId,
      transactionType: dto.pointsDelta > 0 ? 'MANUAL_CREDIT' : 'MANUAL_DEBIT',
      pointsCredited: dto.pointsDelta > 0 ? dto.pointsDelta : 0,
      pointsDebited: dto.pointsDelta < 0 ? Math.abs(dto.pointsDelta) : 0,
      referenceType: 'MANUAL_ADJUSTMENT',
      idempotencyKey,
      description: dto.reason.trim(),
      createdById: actorId,
    });
  }

  async expirePoints(organizationId: string) {
    const now = new Date();
    const expirable = await this.prisma.loyaltyLedgerEntry.findMany({
      where: {
        organizationId,
        isExpired: false,
        pointsCredited: { gt: 0 },
        expiresAt: { lte: now },
      },
      include: { account: true },
      take: 100,
    });

    let expiredTotal = 0;
    for (const entry of expirable) {
      await this.prisma.$transaction(async (tx) => {
        const currentAcc = await tx.loyaltyAccount.findUnique({
          where: { id: entry.accountId },
        });
        if (!currentAcc) return;
        const debit = Math.min(entry.pointsCredited, currentAcc.pointsBalance);
        if (debit > 0) {
          await this.ledgerService.postEntryInTx(tx, {
            organizationId,
            customerId: entry.customerId,
            transactionType: 'EXPIRY',
            pointsDebited: debit,
            referenceType: 'EXPIRY',
            referenceId: entry.id,
            idempotencyKey: `exp_${entry.id}`,
            description: `Expired ${debit} pts from entry ${entry.id}`,
          });
          expiredTotal += debit;
        }
        await tx.loyaltyLedgerEntry.update({
          where: { id: entry.id },
          data: { isExpired: true },
        });
      });
    }

    return {
      processedEntries: expirable.length,
      expiredPointsTotal: expiredTotal,
    };
  }

  async listAccounts(organizationId: string) {
    return this.prisma.loyaltyAccount.findMany({
      where: { organizationId },
      orderBy: { pointsBalance: 'desc' },
      include: {
        customer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
        tier: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async getAccountDetail(organizationId: string, accountId: string) {
    const account = await this.prisma.loyaltyAccount.findFirst({
      where: { id: accountId, organizationId },
      include: {
        customer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
        tier: true,
        ledgerEntries: { orderBy: { createdAt: 'desc' }, take: 50 },
        tierHistory: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!account) {
      throw new NotFoundException('Loyalty account not found');
    }
    return account;
  }

  async listTransactions(organizationId: string) {
    return this.prisma.loyaltyLedgerEntry.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
