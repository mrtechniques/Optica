import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  CancelSubscriptionDto,
  ChangePlanPreviewDto,
  ExtendTrialDto,
  UpdateBillingDetailsDto,
} from './dto/subscriptions.dto';
import { calculateProration, calculateSubscriptionGst } from './proration.util';
import { SubscriptionBillingService } from './subscription-billing.service';
import { SubscriptionInvoicesService } from './subscription-invoices.service';
import { SubscriptionLimitsService } from './subscription-limits.service';

@Injectable()
export class SubscriptionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limitsService: SubscriptionLimitsService,
    private readonly billingService: SubscriptionBillingService,
    private readonly invoicesService: SubscriptionInvoicesService,
  ) {}

  async getMySubscription(organizationId: string) {
    const subscription = await this.prisma.subscription.findUnique({
      where: { organizationId },
      include: {
        plan: true,
        planVersion: true,
      },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found for organization');
    }

    const usage = await this.limitsService.getUsageSummary(organizationId);
    const now = Date.now();
    const trialDaysRemaining =
      subscription.trialEndsAt && subscription.trialEndsAt.getTime() > now
        ? Math.ceil(
            (subscription.trialEndsAt.getTime() - now) / (24 * 60 * 60 * 1000),
          )
        : 0;

    return {
      subscription,
      trialDaysRemaining,
      usage,
    };
  }

  async getHistory(organizationId: string) {
    return this.prisma.subscriptionHistory.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async previewPlanChange(organizationId: string, dto: ChangePlanPreviewDto) {
    const [config, subscription, targetPlan, usage] = await Promise.all([
      this.billingService.getBillingConfig(),
      this.prisma.subscription.findUnique({
        where: { organizationId },
        include: { plan: true },
      }),
      this.prisma.subscriptionPlan.findUnique({
        where: { id: dto.targetPlanId },
      }),
      this.limitsService.getUsageSummary(organizationId),
    ]);

    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }
    if (!targetPlan || !targetPlan.isActive) {
      throw new NotFoundException('Target plan not found or inactive');
    }

    const currentPrice =
      subscription.billingCycle === 'ANNUAL'
        ? subscription.plan.annualPrice
        : subscription.plan.monthlyPrice;
    const targetPrice =
      dto.targetBillingCycle === 'ANNUAL'
        ? targetPlan.annualPrice
        : targetPlan.monthlyPrice;

    const now = new Date();
    const periodStart =
      subscription.currentPeriodStart ?? subscription.startsAt;
    const periodEnd =
      subscription.currentPeriodEnd ??
      subscription.endsAt ??
      new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);

    const proration =
      subscription.status === 'ACTIVE'
        ? calculateProration({
            currentPrice,
            targetPrice,
            periodStart,
            periodEnd,
            now,
          })
        : {
            remainingDays: 0,
            totalDays: 30,
            unusedCredit: new Prisma.Decimal('0.00'),
            newCharge: targetPrice,
            netTaxableAmount: targetPrice,
            isUpgrade: targetPrice.greaterThanOrEqualTo(currentPrice),
          };

    const gst = calculateSubscriptionGst({
      taxableAmount: proration.netTaxableAmount,
      gstEnabled: config.gstEnabled,
      gstRatePercent: config.gstRatePercent,
      platformStateCode: config.platformStateCode,
      orgStateCode: subscription.billingStateCode,
    });

    const limitWarnings: string[] = [];
    if (
      targetPlan.maxBranches !== null &&
      usage.usage.activeBranchesCount > targetPlan.maxBranches
    ) {
      limitWarnings.push(
        `Active branches (${usage.usage.activeBranchesCount}) exceed target plan limit (${targetPlan.maxBranches}). Existing branches remain intact, but new branch creation will be blocked.`,
      );
    }
    if (
      targetPlan.maxUsers !== null &&
      usage.usage.activeUsersCount > targetPlan.maxUsers
    ) {
      limitWarnings.push(
        `Active users (${usage.usage.activeUsersCount}) exceed target plan limit (${targetPlan.maxUsers}).`,
      );
    }

    return {
      currentPlan: {
        id: subscription.plan.id,
        name: subscription.plan.name,
        billingCycle: subscription.billingCycle,
      },
      targetPlan: {
        id: targetPlan.id,
        name: targetPlan.name,
        billingCycle: dto.targetBillingCycle,
      },
      proration: {
        ...proration,
        unusedCredit: proration.unusedCredit.toFixed(2),
        newCharge: proration.newCharge.toFixed(2),
        netTaxableAmount: proration.netTaxableAmount.toFixed(2),
      },
      tax: {
        taxableAmount: gst.taxableAmount.toFixed(2),
        cgstAmount: gst.cgstAmount.toFixed(2),
        sgstAmount: gst.sgstAmount.toFixed(2),
        igstAmount: gst.igstAmount.toFixed(2),
        totalTaxAmount: gst.totalTaxAmount.toFixed(2),
        totalAmount: gst.totalAmount.toFixed(2),
        isInterState: gst.isInterState,
      },
      limitWarnings,
    };
  }

  async cancelSubscription(
    organizationId: string,
    dto: CancelSubscriptionDto,
    actorId: string,
    actorEmail: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.findUnique({
        where: { organizationId },
      });
      if (!subscription) {
        throw new NotFoundException('Subscription not found');
      }
      if (subscription.status === 'CANCELLED') {
        throw new ConflictException('Subscription is already cancelled');
      }

      const now = new Date();
      const updated = await tx.subscription.update({
        where: { id: subscription.id },
        data: dto.immediate
          ? {
              status: 'CANCELLED',
              autoRenew: false,
              cancelAtPeriodEnd: false,
              cancelledAt: now,
              cancellationReason: dto.reason.trim(),
              nextBillingDate: null,
            }
          : {
              autoRenew: false,
              cancelAtPeriodEnd: true,
              cancelledAt: now,
              cancellationReason: dto.reason.trim(),
              nextBillingDate: null,
            },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId: subscription.id,
          organizationId,
          eventType: dto.immediate
            ? 'SUBSCRIPTION_CANCELLED_IMMEDIATE'
            : 'SUBSCRIPTION_CANCEL_SCHEDULED',
          previousStatus: subscription.status,
          newStatus: updated.status,
          actorType: 'USER',
          actorId,
          actorEmail,
          reason: dto.reason.trim(),
        },
      });

      return updated;
    });
  }

  async updateBillingDetails(
    organizationId: string,
    dto: UpdateBillingDetailsDto,
  ) {
    const subscription = await this.prisma.subscription.findUnique({
      where: { organizationId },
    });
    if (!subscription) {
      throw new NotFoundException('Subscription not found');
    }

    return this.prisma.subscription.update({
      where: { id: subscription.id },
      data: {
        ...(dto.billingName !== undefined
          ? { billingName: dto.billingName.trim() || null }
          : {}),
        ...(dto.billingEmail !== undefined
          ? { billingEmail: dto.billingEmail.trim().toLowerCase() || null }
          : {}),
        ...(dto.billingPhone !== undefined
          ? { billingPhone: dto.billingPhone.trim() || null }
          : {}),
        ...(dto.billingAddress !== undefined
          ? { billingAddress: dto.billingAddress.trim() || null }
          : {}),
        ...(dto.billingStateCode !== undefined
          ? { billingStateCode: dto.billingStateCode.trim() || null }
          : {}),
        ...(dto.billingGstin !== undefined
          ? { billingGstin: dto.billingGstin.trim().toUpperCase() || null }
          : {}),
        ...(dto.autoRenew !== undefined ? { autoRenew: dto.autoRenew } : {}),
      },
    });
  }

  async extendTrial(
    organizationId: string,
    dto: ExtendTrialDto,
    actorId: string,
    actorEmail: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.findUnique({
        where: { organizationId },
      });
      if (!subscription) {
        throw new NotFoundException('Subscription not found');
      }
      if (subscription.status !== 'TRIAL') {
        throw new BadRequestException(
          `Cannot extend trial when subscription status is ${subscription.status}`,
        );
      }

      const base =
        subscription.trialEndsAt && subscription.trialEndsAt > new Date()
          ? subscription.trialEndsAt
          : new Date();
      const newTrialEnd = new Date(
        base.getTime() + dto.additionalDays * 24 * 60 * 60 * 1000,
      );

      const updated = await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          trialEndsAt: newTrialEnd,
          endsAt: newTrialEnd,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId: subscription.id,
          organizationId,
          eventType: 'TRIAL_EXTENDED',
          previousStatus: subscription.status,
          newStatus: updated.status,
          actorType: 'PLATFORM_ADMIN',
          actorId,
          actorEmail,
          reason: dto.reason.trim(),
          metadata: {
            additionalDays: dto.additionalDays,
            newTrialEnd: newTrialEnd.toISOString(),
          },
        },
      });

      return updated;
    });
  }

  async renewForPeriod(
    organizationId: string,
    periodKey: string,
    actorId: string,
    actorEmail: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const subscription = await tx.subscription.findUnique({
        where: { organizationId },
        include: { plan: true },
      });
      if (!subscription) {
        throw new NotFoundException('Subscription not found');
      }
      if (['CANCELLED', 'EXPIRED', 'SUSPENDED'].includes(subscription.status)) {
        throw new ConflictException(
          `Cancelled or inactive subscription (${subscription.status}) cannot be renewed`,
        );
      }

      const renewalIdempotencyKey = `renew_${subscription.id}_${periodKey}`;
      const existingInv = await tx.subscriptionInvoice.findUnique({
        where: { idempotencyKey: renewalIdempotencyKey },
      });
      if (existingInv) {
        throw new ConflictException(
          `Subscription already renewed for billing period ${periodKey}`,
        );
      }

      const start = subscription.currentPeriodEnd ?? new Date();
      const end = new Date(start);
      if (subscription.billingCycle === 'ANNUAL') {
        end.setFullYear(end.getFullYear() + 1);
      } else {
        end.setMonth(end.getMonth() + 1);
      }

      const amount =
        subscription.billingCycle === 'ANNUAL'
          ? subscription.plan.annualPrice
          : subscription.plan.monthlyPrice;

      const invoice = await this.invoicesService.generateInvoiceInTx(tx, {
        subscriptionId: subscription.id,
        organizationId,
        idempotencyKey: renewalIdempotencyKey,
        planName: subscription.plan.name,
        billingCycle: subscription.billingCycle,
        periodStart: start,
        periodEnd: end,
        baseAmount: amount,
        status: 'ISSUED',
      });

      const updated = await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          currentPeriodStart: start,
          currentPeriodEnd: end,
          endsAt: end,
          nextBillingDate: subscription.autoRenew ? end : null,
        },
      });

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId: subscription.id,
          organizationId,
          eventType: 'SUBSCRIPTION_RENEWED',
          previousStatus: subscription.status,
          newStatus: updated.status,
          actorType: 'PLATFORM_ADMIN',
          actorId,
          actorEmail,
          reason: `Renewed for period ${periodKey}`,
          metadata: { invoiceNumber: invoice.invoiceNumber },
        },
      });

      return { subscription: updated, invoice };
    });
  }

  async listAllPlatformSubscriptions() {
    return this.prisma.subscription.findMany({
      orderBy: { updatedAt: 'desc' },
      include: {
        organization: { select: { id: true, name: true, status: true } },
        plan: { select: { id: true, code: true, name: true } },
      },
    });
  }
}
