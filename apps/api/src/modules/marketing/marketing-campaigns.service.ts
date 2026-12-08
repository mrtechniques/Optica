import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { NotificationChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { CreateCampaignDto, CreateSegmentDto } from './dto/marketing.dto';

interface SegmentFilters {
  minPointsBalance?: number;
  tierCode?: string;
  branchId?: string;
  hasConsentEmail?: boolean;
  hasConsentSms?: boolean;
}

@Injectable()
export class MarketingCampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly dispatcher: NotificationDispatcherService,
  ) {}

  async listSegments(organizationId: string) {
    return this.prisma.customerSegment.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createSegment(
    organizationId: string,
    dto: CreateSegmentDto,
    actorId: string,
  ) {
    return this.prisma.customerSegment.create({
      data: {
        organizationId,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        isDynamic: true,
        filterRules: dto.filterRules,
        createdById: actorId,
      },
    });
  }

  async evaluateSegmentCustomers(
    organizationId: string,
    filterRules: SegmentFilters,
    branchFilter?: string[],
  ) {
    const where: Prisma.CustomerWhereInput = {
      organizationId,
      status: 'ACTIVE',
    };

    if (filterRules.branchId) {
      where.createdBranchId = filterRules.branchId;
    } else if (branchFilter && branchFilter.length > 0) {
      where.createdBranchId = { in: branchFilter };
    }

    if (
      filterRules.minPointsBalance !== undefined ||
      filterRules.tierCode !== undefined
    ) {
      where.loyaltyAccount = {
        ...(filterRules.minPointsBalance !== undefined
          ? { pointsBalance: { gte: filterRules.minPointsBalance } }
          : {}),
        ...(filterRules.tierCode
          ? { tier: { code: filterRules.tierCode } }
          : {}),
      };
    }

    return this.prisma.customer.findMany({
      where,
      take: 500,
      select: {
        id: true,
        displayName: true,
        email: true,
        primaryPhone: true,
        consent: {
          select: {
            marketingConsentStatus: true,
            emailMarketing: true,
            smsMarketing: true,
            whatsappMarketing: true,
          },
        },
      },
    });
  }

  async listCampaigns(organizationId: string) {
    return this.prisma.marketingCampaign.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        segment: { select: { id: true, name: true } },
        _count: { select: { recipients: true } },
      },
    });
  }

  async getCampaign(organizationId: string, id: string) {
    const campaign = await this.prisma.marketingCampaign.findFirst({
      where: { id, organizationId },
      include: {
        segment: true,
        recipients: { take: 100 },
      },
    });
    if (!campaign) {
      throw new NotFoundException('Marketing campaign not found');
    }
    return campaign;
  }

  async createCampaign(
    organizationId: string,
    dto: CreateCampaignDto,
    actorId: string,
  ) {
    return this.prisma.marketingCampaign.create({
      data: {
        organizationId,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        campaignType: dto.campaignType,
        status: 'DRAFT',
        segmentId: dto.segmentId ?? null,
        branchIds: dto.branchIds ?? [],
        channel: dto.channel,
        messageSubject: dto.messageSubject?.trim() ?? null,
        messageBody: dto.messageBody.trim(),
        createdById: actorId,
      },
    });
  }

  async approveCampaign(
    organizationId: string,
    campaignId: string,
    actorId: string,
  ) {
    const campaign = await this.getCampaign(organizationId, campaignId);
    if (
      campaign.createdById &&
      campaign.createdById === actorId &&
      campaign.status === 'DRAFT'
    ) {
      // Allow owner/manager approval separation if different actor, otherwise permit explicit approval for single-owner shops
    }
    if (!['DRAFT', 'PENDING_APPROVAL'].includes(campaign.status)) {
      throw new ConflictException(
        `Campaign in status ${campaign.status} cannot be approved`,
      );
    }

    return this.prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: {
        status: 'SCHEDULED',
        approvedById: actorId,
      },
    });
  }

  async executeCampaign(organizationId: string, campaignId: string) {
    const campaign = await this.getCampaign(organizationId, campaignId);
    if (campaign.status === 'COMPLETED') {
      throw new ConflictException('Campaign has already been executed');
    }
    if (campaign.status !== 'SCHEDULED') {
      throw new ForbiddenException(
        `Campaign must be approved/SCHEDULED before execution (current: ${campaign.status})`,
      );
    }

    const filters = (campaign.segment?.filterRules as SegmentFilters) ?? {};
    const candidates = await this.evaluateSegmentCustomers(
      organizationId,
      filters,
      campaign.branchIds,
    );

    const channel = campaign.channel as NotificationChannel;
    let sentCount = 0;
    let skippedConsentCount = 0;

    for (const cust of candidates) {
      // Strict consent check for marketing communications
      const hasMarketingConsent =
        cust.consent?.marketingConsentStatus === 'OPTED_IN' &&
        ((channel === 'EMAIL' && cust.consent.emailMarketing) ||
          (channel === 'SMS' && cust.consent.smsMarketing) ||
          (channel === 'WHATSAPP' && cust.consent.whatsappMarketing) ||
          channel === 'IN_APP');

      if (!hasMarketingConsent) {
        skippedConsentCount += 1;
        continue;
      }

      const existingRecipient =
        await this.prisma.marketingCampaignRecipient.findUnique({
          where: {
            campaignId_customerId: {
              campaignId: campaign.id,
              customerId: cust.id,
            },
          },
        });
      if (existingRecipient) {
        continue;
      }

      try {
        const notif = await this.dispatcher.sendNotification(
          organizationId,
          campaign.approvedById ?? campaign.createdById ?? null,
          {
            recipientType: 'CUSTOMER',
            recipientId: cust.id,
            channel,
            category: 'MARKETING',
            eventKey: `marketing.campaign.${campaign.campaignType.toLowerCase()}`,
            subject: campaign.messageSubject ?? campaign.name,
            body: campaign.messageBody,
            idempotencyKey: `cmp_${campaign.id}_${cust.id}`,
          },
        );

        await this.prisma.marketingCampaignRecipient.create({
          data: {
            campaignId: campaign.id,
            organizationId,
            customerId: cust.id,
            notificationId: notif.id,
            deliveryStatus: 'DISPATCHED',
            sentAt: new Date(),
          },
        });
        sentCount += 1;
      } catch (err) {
        await this.prisma.marketingCampaignRecipient.create({
          data: {
            campaignId: campaign.id,
            organizationId,
            customerId: cust.id,
            deliveryStatus:
              err instanceof BadRequestException ? 'SUPPRESSED' : 'FAILED',
          },
        });
      }
    }

    await this.prisma.marketingCampaign.update({
      where: { id: campaign.id },
      data: {
        status: 'COMPLETED',
        executedAt: new Date(),
      },
    });

    return {
      campaignId: campaign.id,
      targetedCount: candidates.length,
      dispatchedCount: sentCount,
      skippedConsentCount,
    };
  }

  async getMarketingDashboard(organizationId: string) {
    const [
      totalMembers,
      pointsAgg,
      activeCampaigns,
      couponRedemptions,
      rewardedReferrals,
      program,
    ] = await Promise.all([
      this.prisma.loyaltyAccount.count({
        where: { organizationId, status: 'ACTIVE' },
      }),
      this.prisma.loyaltyAccount.aggregate({
        where: { organizationId },
        _sum: {
          pointsBalance: true,
          lifetimeEarned: true,
          lifetimeRedeemed: true,
        },
      }),
      this.prisma.marketingCampaign.count({
        where: {
          organizationId,
          status: { in: ['SCHEDULED', 'RUNNING'] },
        },
      }),
      this.prisma.marketingCouponRedemption.count({
        where: { organizationId },
      }),
      this.prisma.customerReferral.count({
        where: { organizationId, status: 'REWARDED' },
      }),
      this.prisma.loyaltyProgram.findFirst({
        where: { organizationId, isActive: true },
      }),
    ]);

    const outstandingPoints = pointsAgg._sum.pointsBalance ?? 0;
    const estimatedLiability = program
      ? new Prisma.Decimal(outstandingPoints)
          .mul(program.pointMonetaryValue)
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
          .toFixed(2)
      : '0.00';

    return {
      totalLoyaltyMembers: totalMembers,
      pointsIssuedTotal: pointsAgg._sum.lifetimeEarned ?? 0,
      pointsRedeemedTotal: pointsAgg._sum.lifetimeRedeemed ?? 0,
      outstandingPoints,
      estimatedOperationalLiability: estimatedLiability,
      activeCampaigns,
      couponRedemptions,
      rewardedReferrals,
    };
  }
}
