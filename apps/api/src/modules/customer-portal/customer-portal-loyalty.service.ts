import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { LoyaltyLedgerService } from '../marketing/loyalty-ledger.service';
import { LoyaltyTiersRewardsService } from '../marketing/loyalty-tiers-rewards.service';

@Injectable()
export class CustomerPortalLoyaltyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LoyaltyLedgerService,
    private readonly tiersRewardsService: LoyaltyTiersRewardsService,
  ) {}

  async getLoyaltyOverview(organizationId: string, customerId: string) {
    const account = await this.prisma.$transaction((tx) =>
      this.ledgerService.getOrCreateAccountInTx(tx, organizationId, customerId),
    );
    const [fullAccount, program, activeRewards] = await Promise.all([
      this.prisma.loyaltyAccount.findUnique({
        where: { id: account.id },
        include: { tier: true },
      }),
      this.prisma.loyaltyProgram.findFirst({
        where: { organizationId, isActive: true },
      }),
      this.prisma.loyaltyReward.findMany({
        where: { organizationId, isActive: true },
        orderBy: { pointsRequired: 'asc' },
      }),
    ]);

    return {
      account: fullAccount,
      program: program
        ? {
            name: program.name,
            pointMonetaryValue: program.pointMonetaryValue,
            minRedemptionPoints: program.minRedemptionPoints,
          }
        : null,
      availableRewardsCount: activeRewards.length,
    };
  }

  async listPointsHistory(organizationId: string, customerId: string) {
    return this.prisma.loyaltyLedgerEntry.findMany({
      where: { organizationId, customerId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async listRewards(organizationId: string) {
    return this.tiersRewardsService.listRewards(organizationId);
  }

  async redeemReward(
    organizationId: string,
    customerId: string,
    rewardId: string,
  ) {
    return this.tiersRewardsService.redeemReward(organizationId, rewardId, {
      customerId,
    });
  }

  async listCoupons(organizationId: string) {
    return this.prisma.marketingCoupon.findMany({
      where: {
        organizationId,
        isActive: true,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        code: true,
        description: true,
        discountType: true,
        discountValue: true,
        minPurchaseAmount: true,
        expiresAt: true,
      },
    });
  }

  async listReferrals(organizationId: string, customerId: string) {
    const [program, referrals] = await Promise.all([
      this.prisma.referralProgram.findFirst({
        where: { organizationId, isActive: true },
      }),
      this.prisma.customerReferral.findMany({
        where: { organizationId, referrerCustomerId: customerId },
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          referralCode: true,
          status: true,
          rewardedAt: true,
          createdAt: true,
        },
      }),
    ]);
    return { program, referrals };
  }
}
