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
  CreateMarketingCouponDto,
  CreateReferralDto,
  UpsertReferralProgramDto,
  ValidateCouponDto,
} from './dto/marketing.dto';
import { LoyaltyLedgerService } from './loyalty-ledger.service';

@Injectable()
export class MarketingCouponsReferralsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledgerService: LoyaltyLedgerService,
  ) {}

  async listCoupons(organizationId: string) {
    return this.prisma.marketingCoupon.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCoupon(organizationId: string, dto: CreateMarketingCouponDto) {
    const code = dto.code.trim().toUpperCase();
    const existing = await this.prisma.marketingCoupon.findUnique({
      where: { organizationId_code: { organizationId, code } },
    });
    if (existing) {
      throw new ConflictException(`Coupon code ${code} already exists`);
    }

    return this.prisma.marketingCoupon.create({
      data: {
        organizationId,
        code,
        description: dto.description?.trim() ?? null,
        discountType: dto.discountType,
        discountValue: new Prisma.Decimal(dto.discountValue.toFixed(2)),
        maxDiscount:
          dto.maxDiscount !== undefined
            ? new Prisma.Decimal(dto.maxDiscount.toFixed(2))
            : null,
        minPurchaseAmount: new Prisma.Decimal(
          (dto.minPurchaseAmount ?? 0).toFixed(2),
        ),
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        totalUsageLimit: dto.totalUsageLimit ?? null,
        perCustomerLimit: dto.perCustomerLimit ?? 1,
        eligibleBranchIds: dto.eligibleBranchIds ?? [],
        isStackable: dto.isStackable ?? false,
      },
    });
  }

  async validateCoupon(organizationId: string, dto: ValidateCouponDto) {
    const code = dto.code.trim().toUpperCase();
    const coupon = await this.prisma.marketingCoupon.findUnique({
      where: { organizationId_code: { organizationId, code } },
    });

    if (!coupon || !coupon.isActive) {
      throw new NotFoundException('Coupon not found or inactive');
    }

    const now = new Date();
    if (coupon.startsAt > now) {
      throw new BadRequestException('Coupon is not active yet');
    }
    if (coupon.expiresAt && coupon.expiresAt <= now) {
      throw new BadRequestException('Coupon has expired');
    }
    if (
      coupon.eligibleBranchIds.length > 0 &&
      dto.branchId &&
      !coupon.eligibleBranchIds.includes(dto.branchId)
    ) {
      throw new BadRequestException('Coupon is not valid at this branch');
    }
    if (
      coupon.totalUsageLimit !== null &&
      coupon.usedCount >= coupon.totalUsageLimit
    ) {
      throw new ConflictException('Coupon usage limit reached');
    }

    const purchaseAmount = new Prisma.Decimal(dto.purchaseAmount.toFixed(2));
    if (purchaseAmount.lessThan(coupon.minPurchaseAmount)) {
      throw new BadRequestException(
        `Minimum purchase of ₹${coupon.minPurchaseAmount.toFixed(2)} required`,
      );
    }

    if (dto.customerId && coupon.perCustomerLimit !== null) {
      const custUses = await this.prisma.marketingCouponRedemption.count({
        where: { couponId: coupon.id, customerId: dto.customerId },
      });
      if (custUses >= coupon.perCustomerLimit) {
        throw new ConflictException(
          'Customer has reached the usage limit for this coupon',
        );
      }
    }

    let discountAmount = new Prisma.Decimal('0.00');
    if (coupon.discountType === 'PERCENTAGE') {
      discountAmount = purchaseAmount
        .mul(coupon.discountValue)
        .div(new Prisma.Decimal('100'))
        .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      if (
        coupon.maxDiscount &&
        discountAmount.greaterThan(coupon.maxDiscount)
      ) {
        discountAmount = coupon.maxDiscount;
      }
    } else {
      discountAmount = coupon.discountValue;
    }

    if (discountAmount.greaterThan(purchaseAmount)) {
      discountAmount = purchaseAmount;
    }

    return {
      valid: true,
      couponId: coupon.id,
      code: coupon.code,
      discountType: coupon.discountType,
      discountAmount: discountAmount.toFixed(2),
      isStackable: coupon.isStackable,
    };
  }

  async redeemCoupon(params: {
    organizationId: string;
    code: string;
    purchaseAmount: Prisma.Decimal;
    customerId?: string | null;
    branchId?: string | null;
    saleId?: string | null;
    idempotencyKey?: string;
  }) {
    const idempotencyKey =
      params.idempotencyKey?.trim() ||
      `cpn_${params.organizationId}_${params.code}_${randomUUID()}`;

    const validation = await this.validateCoupon(params.organizationId, {
      code: params.code,
      purchaseAmount: Number(params.purchaseAmount.toFixed(2)),
      customerId: params.customerId ?? undefined,
      branchId: params.branchId ?? undefined,
    });

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.marketingCouponRedemption.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return { redemption: existing, duplicate: true };
      }

      await tx.$queryRaw`SELECT id FROM marketing_coupons WHERE id = ${validation.couponId}::uuid FOR UPDATE`;

      const coupon = await tx.marketingCoupon.findUniqueOrThrow({
        where: { id: validation.couponId },
      });
      if (
        coupon.totalUsageLimit !== null &&
        coupon.usedCount >= coupon.totalUsageLimit
      ) {
        throw new ConflictException('Coupon total usage limit reached');
      }

      await tx.marketingCoupon.update({
        where: { id: coupon.id },
        data: { usedCount: { increment: 1 } },
      });

      const redemption = await tx.marketingCouponRedemption.create({
        data: {
          organizationId: params.organizationId,
          couponId: coupon.id,
          customerId: params.customerId ?? null,
          branchId: params.branchId ?? null,
          saleId: params.saleId ?? null,
          discountAmount: new Prisma.Decimal(validation.discountAmount),
          idempotencyKey,
        },
      });

      return { redemption, duplicate: false };
    });
  }

  // ---------------------------------------------------------------------------
  // REFERRALS
  // ---------------------------------------------------------------------------

  async getReferralProgram(organizationId: string) {
    return this.prisma.referralProgram.findFirst({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async upsertReferralProgram(
    organizationId: string,
    dto: UpsertReferralProgramDto,
  ) {
    const existing = await this.getReferralProgram(organizationId);
    if (existing) {
      return this.prisma.referralProgram.update({
        where: { id: existing.id },
        data: {
          name: dto.name.trim(),
          isActive: dto.isActive,
          minQualifyingSpend: new Prisma.Decimal(
            dto.minQualifyingSpend.toFixed(2),
          ),
          referrerBonusPoints: dto.referrerBonusPoints,
          referredBonusPoints: dto.referredBonusPoints,
          maxReferralsPerUser: dto.maxReferralsPerUser ?? 25,
        },
      });
    }

    return this.prisma.referralProgram.create({
      data: {
        organizationId,
        name: dto.name.trim(),
        isActive: dto.isActive,
        minQualifyingSpend: new Prisma.Decimal(
          dto.minQualifyingSpend.toFixed(2),
        ),
        referrerBonusPoints: dto.referrerBonusPoints,
        referredBonusPoints: dto.referredBonusPoints,
        maxReferralsPerUser: dto.maxReferralsPerUser ?? 25,
      },
    });
  }

  async listReferrals(organizationId: string) {
    return this.prisma.customerReferral.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        referrerCustomer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
        referredCustomer: {
          select: { id: true, customerNumber: true, displayName: true },
        },
      },
    });
  }

  async createReferral(organizationId: string, dto: CreateReferralDto) {
    if (dto.referrerCustomerId === dto.referredCustomerId) {
      throw new BadRequestException('Self-referrals are not permitted');
    }

    const program = await this.getReferralProgram(organizationId);
    if (!program || !program.isActive) {
      throw new BadRequestException('No active referral programme configured');
    }

    const [referrer, referred, circular] = await Promise.all([
      this.prisma.customer.findFirst({
        where: { id: dto.referrerCustomerId, organizationId },
      }),
      this.prisma.customer.findFirst({
        where: { id: dto.referredCustomerId, organizationId },
      }),
      this.prisma.customerReferral.findFirst({
        where: {
          organizationId,
          referrerCustomerId: dto.referredCustomerId,
          referredCustomerId: dto.referrerCustomerId,
        },
      }),
    ]);

    if (!referrer || !referred) {
      throw new NotFoundException('Referrer or referred customer not found');
    }
    if (circular) {
      throw new BadRequestException('Circular referrals are not permitted');
    }

    const existing = await this.prisma.customerReferral.findUnique({
      where: {
        organizationId_referrerCustomerId_referredCustomerId: {
          organizationId,
          referrerCustomerId: dto.referrerCustomerId,
          referredCustomerId: dto.referredCustomerId,
        },
      },
    });
    if (existing) {
      throw new ConflictException('Referral relationship already recorded');
    }

    if (program.maxReferralsPerUser !== null) {
      const count = await this.prisma.customerReferral.count({
        where: { organizationId, referrerCustomerId: dto.referrerCustomerId },
      });
      if (count >= program.maxReferralsPerUser) {
        throw new ConflictException(
          'Referrer has reached maximum referrals limit',
        );
      }
    }

    const referralCode = `REF-${referrer.customerNumber}-${Date.now().toString(36).toUpperCase().slice(-4)}`;
    return this.prisma.customerReferral.create({
      data: {
        organizationId,
        programId: program.id,
        referralCode,
        referrerCustomerId: dto.referrerCustomerId,
        referredCustomerId: dto.referredCustomerId,
        status: 'PENDING',
        expiresAt: new Date(
          Date.now() + program.expiryDays * 24 * 60 * 60 * 1000,
        ),
      },
    });
  }

  async qualifyAndRewardReferral(
    organizationId: string,
    referralId: string,
    qualifyingSaleId: string,
    saleAmount: Prisma.Decimal,
  ) {
    const referral = await this.prisma.customerReferral.findFirst({
      where: { id: referralId, organizationId },
      include: { program: true },
    });
    if (!referral) {
      throw new NotFoundException('Referral not found');
    }
    if (referral.status === 'REWARDED') {
      return { rewarded: false, reason: 'Already rewarded', referral };
    }
    if (referral.expiresAt && referral.expiresAt <= new Date()) {
      await this.prisma.customerReferral.update({
        where: { id: referral.id },
        data: { status: 'EXPIRED' },
      });
      throw new BadRequestException('Referral has expired');
    }
    if (saleAmount.lessThan(referral.program.minQualifyingSpend)) {
      throw new BadRequestException(
        `Sale amount does not meet minimum qualifying spend (₹${referral.program.minQualifyingSpend.toFixed(2)})`,
      );
    }

    const existingSaleReferral = await this.prisma.customerReferral.findUnique({
      where: { qualifyingSaleId },
      select: { id: true },
    });
    if (existingSaleReferral) {
      throw new ConflictException(
        'This sale has already been used to qualify a referral',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      if (referral.program.referrerBonusPoints > 0) {
        await this.ledgerService.postEntryInTx(tx, {
          organizationId,
          customerId: referral.referrerCustomerId,
          transactionType: 'REFERRAL_REWARD',
          pointsCredited: referral.program.referrerBonusPoints,
          referenceType: 'REFERRAL',
          referenceId: referral.id,
          idempotencyKey: `ref_referrer_${referral.id}`,
          description: `Referral reward for ${referral.referralCode}`,
        });
      }

      if (referral.program.referredBonusPoints > 0) {
        await this.ledgerService.postEntryInTx(tx, {
          organizationId,
          customerId: referral.referredCustomerId,
          transactionType: 'REFERRAL_REWARD',
          pointsCredited: referral.program.referredBonusPoints,
          referenceType: 'REFERRAL',
          referenceId: referral.id,
          idempotencyKey: `ref_referred_${referral.id}`,
          description: `Welcome referral bonus (${referral.referralCode})`,
        });
      }

      const updated = await tx.customerReferral.update({
        where: { id: referral.id },
        data: {
          status: 'REWARDED',
          qualifyingSaleId,
          rewardedAt: new Date(),
        },
      });

      return { rewarded: true, referral: updated };
    });
  }
}
