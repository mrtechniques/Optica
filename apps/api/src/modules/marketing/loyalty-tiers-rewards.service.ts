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
  CreateLoyaltyRewardDto,
  CreateLoyaltyTierDto,
  RedeemRewardDto,
} from './dto/marketing.dto';
import { LoyaltyLedgerService } from './loyalty-ledger.service';

@Injectable()
export class LoyaltyTiersRewardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LoyaltyLedgerService,
  ) {}

  async listTiers(organizationId: string) {
    return this.prisma.loyaltyTier.findMany({
      where: { organizationId },
      orderBy: [{ sortOrder: 'asc' }, { minLifetimePoints: 'asc' }],
    });
  }

  async createTier(organizationId: string, dto: CreateLoyaltyTierDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.loyaltyTier.findUnique({
      where: { organizationId_code: { organizationId, code } },
    });
    if (existing) {
      throw new ConflictException(`Tier code ${code} already exists`);
    }

    return this.prisma.loyaltyTier.create({
      data: {
        organizationId,
        name: dto.name.trim(),
        code,
        description: dto.description?.trim() ?? null,
        minLifetimeSpend: new Prisma.Decimal(dto.minLifetimeSpend.toFixed(2)),
        minLifetimePoints: dto.minLifetimePoints,
        earningMultiplier: new Prisma.Decimal(
          (dto.earningMultiplier ?? 1).toFixed(2),
        ),
        birthdayBonusPoints: dto.birthdayBonusPoints ?? 0,
        priorityService: dto.priorityService ?? false,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async evaluateCustomerTier(organizationId: string, customerId: string) {
    const [account, tiers] = await Promise.all([
      this.prisma.loyaltyAccount.findUnique({ where: { customerId } }),
      this.prisma.loyaltyTier.findMany({
        where: { organizationId, isActive: true },
        orderBy: [{ minLifetimePoints: 'desc' }, { sortOrder: 'desc' }],
      }),
    ]);

    if (!account || account.organizationId !== organizationId) {
      throw new NotFoundException('Loyalty account not found');
    }

    const qualified = tiers.find(
      (t) => account.lifetimeEarned >= t.minLifetimePoints,
    );
    if (!qualified || qualified.id === account.tierId) {
      return { changed: false, tierId: account.tierId };
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.loyaltyAccount.update({
        where: { id: account.id },
        data: { tierId: qualified.id },
      });
      await tx.loyaltyTierHistory.create({
        data: {
          organizationId,
          accountId: account.id,
          previousTierId: account.tierId,
          newTierId: qualified.id,
          reason: `Automatic qualification at ${account.lifetimeEarned} lifetime pts`,
        },
      });
    });

    return { changed: true, tierId: qualified.id, tierName: qualified.name };
  }

  async listRewards(organizationId: string) {
    return this.prisma.loyaltyReward.findMany({
      where: { organizationId },
      orderBy: { pointsRequired: 'asc' },
    });
  }

  async createReward(organizationId: string, dto: CreateLoyaltyRewardDto) {
    return this.prisma.loyaltyReward.create({
      data: {
        organizationId,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        rewardType: dto.rewardType ?? 'DISCOUNT_VOUCHER',
        pointsRequired: dto.pointsRequired,
        monetaryValue:
          dto.monetaryValue !== undefined
            ? new Prisma.Decimal(dto.monetaryValue.toFixed(2))
            : null,
        totalLimit: dto.totalLimit ?? null,
        perCustomerLimit: dto.perCustomerLimit ?? null,
        validUntil: dto.validUntil ? new Date(dto.validUntil) : null,
      },
    });
  }

  async redeemReward(
    organizationId: string,
    rewardId: string,
    dto: RedeemRewardDto,
    actorId?: string | null,
  ) {
    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `rwd_${rewardId}_${dto.customerId}_${randomUUID()}`;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.loyaltyRewardRedemption.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return { redemption: existing, duplicate: true };
      }

      const reward = await tx.loyaltyReward.findFirst({
        where: { id: rewardId, organizationId },
      });
      if (!reward || !reward.isActive) {
        throw new NotFoundException('Reward is not available');
      }
      if (reward.validUntil && reward.validUntil <= new Date()) {
        throw new BadRequestException('Reward has expired');
      }
      if (
        reward.totalLimit !== null &&
        reward.redeemedCount >= reward.totalLimit
      ) {
        throw new ConflictException('Reward total redemption limit reached');
      }

      if (reward.perCustomerLimit !== null) {
        const customerCount = await tx.loyaltyRewardRedemption.count({
          where: { rewardId: reward.id, customerId: dto.customerId },
        });
        if (customerCount >= reward.perCustomerLimit) {
          throw new ConflictException(
            'Per-customer reward redemption limit reached',
          );
        }
      }

      const ledgerResult = await this.ledgerService.postEntryInTx(tx, {
        organizationId,
        customerId: dto.customerId,
        transactionType: 'REDEMPTION',
        pointsDebited: reward.pointsRequired,
        referenceType: 'REWARD',
        referenceId: reward.id,
        idempotencyKey: `rwd_ledger_${idempotencyKey}`,
        description: `Redeemed reward: ${reward.name}`,
        createdById: actorId ?? null,
      });

      await tx.loyaltyReward.update({
        where: { id: reward.id },
        data: { redeemedCount: { increment: 1 } },
      });

      const redemptionCode = `RWD-${Date.now().toString(36).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      const redemption = await tx.loyaltyRewardRedemption.create({
        data: {
          organizationId,
          rewardId: reward.id,
          accountId: ledgerResult.account!.id,
          customerId: dto.customerId,
          redemptionCode,
          pointsSpent: reward.pointsRequired,
          status: 'ISSUED',
          idempotencyKey,
        },
      });

      return { redemption, duplicate: false };
    });
  }
}
