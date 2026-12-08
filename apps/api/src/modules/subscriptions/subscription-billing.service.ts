import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentGatewayType, Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../database/prisma.service';
import {
  decryptProviderCredentials,
  encryptProviderCredentials,
} from '../notifications/notification-crypto.util';
import {
  ConfigurePaymentProviderDto,
  RequestRefundDto,
  StartSubscriptionCheckoutDto,
  UpdateBillingConfigDto,
  VerifyPaymentDto,
} from './dto/subscriptions.dto';
import { PaymentGatewayRegistry } from './gateways/payment-gateway.registry';
import {
  calculateProration,
  calculateSubscriptionGst,
  round2,
} from './proration.util';
import { SubscriptionInvoicesService } from './subscription-invoices.service';
import { SubscriptionLimitsService } from './subscription-limits.service';

@Injectable()
export class SubscriptionBillingService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
    private readonly gatewayRegistry: PaymentGatewayRegistry,
    private readonly invoicesService: SubscriptionInvoicesService,
    private readonly limitsService: SubscriptionLimitsService,
  ) {}

  async onModuleInit() {
    await this.getBillingConfig();
    await this.prisma.paymentProviderConfiguration.upsert({
      where: { gateway: 'MOCK_SANDBOX' },
      update: {},
      create: {
        gateway: 'MOCK_SANDBOX',
        displayName: 'OPTICA Sandbox Gateway',
        isEnabled: true,
        isSandbox: true,
      },
    });
  }

  private getEncryptionSecret(): string {
    return (
      this.configService.get<string>('BILLING_CREDENTIALS_KEY') ??
      this.configService.get<string>('NOTIFICATION_CREDENTIALS_KEY') ??
      this.configService.get<string>('JWT_ACCESS_SECRET') ??
      'optica-dev-billing-encryption-key-32b'
    );
  }

  private hashSecret(secret: string): string {
    return createHash('sha256').update(secret).digest('hex');
  }

  private getDecryptedCredentials(
    encryptedCredentials: string | null | undefined,
  ): Record<string, string> {
    if (!encryptedCredentials) {
      return { signingSecret: 'mock_sandbox_secret' };
    }
    return decryptProviderCredentials(
      encryptedCredentials,
      this.getEncryptionSecret(),
    );
  }

  async getBillingConfig() {
    return this.prisma.subscriptionBillingConfig.upsert({
      where: { configKey: 'GLOBAL' },
      update: {},
      create: {
        configKey: 'GLOBAL',
      },
    });
  }

  async updateBillingConfig(dto: UpdateBillingConfigDto, actorId: string) {
    await this.getBillingConfig();
    return this.prisma.subscriptionBillingConfig.update({
      where: { configKey: 'GLOBAL' },
      data: {
        ...(dto.platformLegalName !== undefined
          ? { platformLegalName: dto.platformLegalName.trim() }
          : {}),
        ...(dto.billingAddress !== undefined
          ? { billingAddress: dto.billingAddress.trim() || null }
          : {}),
        ...(dto.platformStateCode !== undefined
          ? { platformStateCode: dto.platformStateCode.trim() }
          : {}),
        ...(dto.platformGstin !== undefined
          ? { platformGstin: dto.platformGstin.trim() || null }
          : {}),
        ...(dto.hsnSacCode !== undefined
          ? { hsnSacCode: dto.hsnSacCode.trim() }
          : {}),
        ...(dto.gstEnabled !== undefined ? { gstEnabled: dto.gstEnabled } : {}),
        ...(dto.gstRatePercent !== undefined
          ? {
              gstRatePercent: new Prisma.Decimal(dto.gstRatePercent.toFixed(2)),
            }
          : {}),
        ...(dto.invoicePrefix !== undefined
          ? { invoicePrefix: dto.invoicePrefix.trim().toUpperCase() }
          : {}),
        ...(dto.activeGateway !== undefined
          ? { activeGateway: dto.activeGateway }
          : {}),
        ...(dto.trialsEnabled !== undefined
          ? { trialsEnabled: dto.trialsEnabled }
          : {}),
        ...(dto.defaultTrialDays !== undefined
          ? { defaultTrialDays: dto.defaultTrialDays }
          : {}),
        ...(dto.gracePeriodDays !== undefined
          ? { gracePeriodDays: dto.gracePeriodDays }
          : {}),
        ...(dto.allowImmediateDowngrade !== undefined
          ? { allowImmediateDowngrade: dto.allowImmediateDowngrade }
          : {}),
        ...(dto.allowRefunds !== undefined
          ? { allowRefunds: dto.allowRefunds }
          : {}),
        ...(dto.refundWindowDays !== undefined
          ? { refundWindowDays: dto.refundWindowDays }
          : {}),
        updatedById: actorId,
      },
    });
  }

  async listPaymentProvidersSafe() {
    const configs = await this.prisma.paymentProviderConfiguration.findMany({
      orderBy: { gateway: 'asc' },
    });
    return configs.map((cfg) => ({
      id: cfg.id,
      gateway: cfg.gateway,
      displayName: cfg.displayName,
      isEnabled: cfg.isEnabled,
      isSandbox: cfg.isSandbox,
      hasCredentials: Boolean(cfg.encryptedCredentials),
      hasWebhookSecret: Boolean(cfg.webhookSecretHash),
      updatedAt: cfg.updatedAt,
    }));
  }

  async configurePaymentProvider(
    dto: ConfigurePaymentProviderDto,
    actorId: string,
  ) {
    const encryptedCredentials = dto.credentials
      ? encryptProviderCredentials(dto.credentials, this.getEncryptionSecret())
      : undefined;
    const webhookSecretHash = dto.webhookSecret
      ? this.hashSecret(dto.webhookSecret)
      : undefined;

    const saved = await this.prisma.paymentProviderConfiguration.upsert({
      where: { gateway: dto.gateway },
      update: {
        displayName: dto.displayName.trim(),
        isEnabled: dto.isEnabled,
        isSandbox: dto.isSandbox,
        ...(encryptedCredentials !== undefined ? { encryptedCredentials } : {}),
        ...(webhookSecretHash !== undefined ? { webhookSecretHash } : {}),
        updatedById: actorId,
      },
      create: {
        gateway: dto.gateway,
        displayName: dto.displayName.trim(),
        isEnabled: dto.isEnabled,
        isSandbox: dto.isSandbox,
        encryptedCredentials: encryptedCredentials ?? null,
        webhookSecretHash: webhookSecretHash ?? null,
        updatedById: actorId,
      },
    });

    return {
      id: saved.id,
      gateway: saved.gateway,
      displayName: saved.displayName,
      isEnabled: saved.isEnabled,
      isSandbox: saved.isSandbox,
      hasCredentials: Boolean(saved.encryptedCredentials),
      hasWebhookSecret: Boolean(saved.webhookSecretHash),
    };
  }

  async createCheckoutOrder(
    organizationId: string,
    dto: StartSubscriptionCheckoutDto,
  ) {
    const [config, subscription, targetPlan] = await Promise.all([
      this.getBillingConfig(),
      this.prisma.subscription.findUnique({
        where: { organizationId },
        include: { plan: true },
      }),
      this.prisma.subscriptionPlan.findUnique({
        where: { id: dto.planId },
      }),
    ]);

    if (!subscription) {
      throw new NotFoundException('Organization subscription record not found');
    }
    if (!targetPlan || !targetPlan.isActive) {
      throw new NotFoundException(
        'Selected subscription plan is not available',
      );
    }

    const gateway = dto.gateway ?? config.activeGateway;
    const providerCfg =
      await this.prisma.paymentProviderConfiguration.findUnique({
        where: { gateway },
      });
    if (!providerCfg || !providerCfg.isEnabled) {
      throw new BadRequestException(
        `Payment gateway ${gateway} is not enabled`,
      );
    }

    const targetPrice =
      dto.billingCycle === 'ANNUAL'
        ? targetPlan.annualPrice
        : targetPlan.monthlyPrice;

    let prorationCredit = new Prisma.Decimal('0.00');
    if (
      subscription.status === 'ACTIVE' &&
      subscription.currentPeriodStart &&
      subscription.currentPeriodEnd &&
      subscription.currentPeriodEnd > new Date()
    ) {
      const currentPrice =
        subscription.billingCycle === 'ANNUAL'
          ? subscription.plan.annualPrice
          : subscription.plan.monthlyPrice;
      const proration = calculateProration({
        currentPrice,
        targetPrice,
        periodStart: subscription.currentPeriodStart,
        periodEnd: subscription.currentPeriodEnd,
        now: new Date(),
      });
      prorationCredit = proration.unusedCredit;
    }

    const rawTaxable = round2(targetPrice.sub(prorationCredit));
    const taxableAmount = rawTaxable.greaterThan(0)
      ? rawTaxable
      : new Prisma.Decimal('0.00');
    const gst = calculateSubscriptionGst({
      taxableAmount,
      gstEnabled: config.gstEnabled,
      gstRatePercent: config.gstRatePercent,
      platformStateCode: config.platformStateCode,
      orgStateCode: subscription.billingStateCode,
    });

    const idempotencyKey =
      dto.idempotencyKey?.trim() ||
      `chk_${organizationId}_${dto.planId}_${dto.billingCycle}_${randomUUID()}`;

    const existingPayment = await this.prisma.subscriptionPayment.findUnique({
      where: { idempotencyKey },
    });
    if (existingPayment) {
      return {
        payment: existingPayment,
        pricing: gst,
        checkoutPayload: {
          gateway: existingPayment.gateway,
          providerOrderId: existingPayment.providerOrderId,
          isSandbox: existingPayment.isSandbox,
        },
      };
    }

    const credentials = this.getDecryptedCredentials(
      providerCfg.encryptedCredentials,
    );
    const adapter = this.gatewayRegistry.getAdapter(gateway);
    const amountMinorUnits = Math.round(
      Number(gst.totalAmount.toFixed(2)) * 100,
    );
    const order = await adapter.createOrder(
      {
        amountMinorUnits,
        currency: targetPlan.currencyCode,
        receipt: idempotencyKey.slice(0, 40),
        notes: { organizationId, planId: targetPlan.id },
      },
      credentials,
    );

    const payment = await this.prisma.subscriptionPayment.create({
      data: {
        subscriptionId: subscription.id,
        organizationId,
        gateway,
        status: 'CREATED',
        isSandbox: providerCfg.isSandbox,
        amount: gst.totalAmount,
        currencyCode: targetPlan.currencyCode,
        providerOrderId: order.providerOrderId,
        idempotencyKey,
        purpose:
          subscription.status === 'ACTIVE'
            ? 'PLAN_CHANGE'
            : 'SUBSCRIPTION_ACTIVATION',
        targetPlanId: targetPlan.id,
        targetCycle: dto.billingCycle,
      },
    });

    return {
      payment,
      pricing: {
        baseAmount: targetPrice,
        prorationCredit,
        ...gst,
      },
      checkoutPayload: order.checkoutPayload,
    };
  }

  async verifyAndCapturePayment(
    organizationId: string,
    dto: VerifyPaymentDto,
    actorId?: string,
    actorEmail?: string,
  ) {
    const payment = await this.prisma.subscriptionPayment.findUnique({
      where: { providerOrderId: dto.providerOrderId },
    });
    if (!payment || payment.organizationId !== organizationId) {
      throw new NotFoundException('Payment order not found');
    }

    if (payment.status === 'CAPTURED') {
      return { payment, alreadyProcessed: true };
    }

    const providerCfg =
      await this.prisma.paymentProviderConfiguration.findUnique({
        where: { gateway: payment.gateway },
      });
    const credentials = this.getDecryptedCredentials(
      providerCfg?.encryptedCredentials,
    );
    const adapter = this.gatewayRegistry.getAdapter(payment.gateway);
    const verified = adapter.verifyPaymentSignature(
      {
        providerOrderId: dto.providerOrderId,
        providerPaymentId: dto.providerPaymentId,
        signature: dto.signature,
      },
      credentials,
    );

    if (!verified) {
      throw new UnauthorizedException(
        'Payment signature verification failed — frontend claim rejected',
      );
    }

    return this.finalizeCapturedPayment(
      payment.id,
      dto.providerPaymentId,
      actorId ?? null,
      actorEmail ?? null,
    );
  }

  async finalizeCapturedPayment(
    paymentId: string,
    providerPaymentId: string,
    actorId: string | null,
    actorEmail: string | null,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: paymentId },
      });
      if (!payment) {
        throw new NotFoundException('Payment not found');
      }
      if (payment.status === 'CAPTURED' && payment.invoiceId) {
        const invoice = await tx.subscriptionInvoice.findUnique({
          where: { id: payment.invoiceId },
        });
        return { payment, invoice, alreadyProcessed: true };
      }

      const subscription = await tx.subscription.findUnique({
        where: { id: payment.subscriptionId },
        include: { plan: true },
      });
      if (!subscription) {
        throw new NotFoundException('Subscription not found');
      }

      const targetPlan = payment.targetPlanId
        ? await tx.subscriptionPlan.findUnique({
            where: { id: payment.targetPlanId },
          })
        : subscription.plan;

      if (!targetPlan) {
        throw new NotFoundException('Target subscription plan not found');
      }

      const targetCycle = payment.targetCycle ?? subscription.billingCycle;
      const now = new Date();
      const periodEnd = new Date(now);
      if (targetCycle === 'ANNUAL') {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      } else {
        periodEnd.setMonth(periodEnd.getMonth() + 1);
      }

      const latestVersion = await tx.subscriptionPlanVersion.findFirst({
        where: { planId: targetPlan.id },
        orderBy: { versionNumber: 'desc' },
      });

      const basePrice =
        targetCycle === 'ANNUAL'
          ? targetPlan.annualPrice
          : targetPlan.monthlyPrice;

      const invoice = await this.invoicesService.generateInvoiceInTx(tx, {
        subscriptionId: subscription.id,
        organizationId: subscription.organizationId,
        idempotencyKey: `inv_${payment.id}`,
        planName: targetPlan.name,
        billingCycle: targetCycle,
        periodStart: now,
        periodEnd,
        baseAmount: basePrice,
        status: 'PAID',
        amountPaid: payment.amount,
      });

      const updatedPayment = await tx.subscriptionPayment.update({
        where: { id: payment.id },
        data: {
          status: 'CAPTURED',
          providerPaymentId,
          invoiceId: invoice.id,
          capturedAt: now,
        },
      });

      const updatedSub = await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          planId: targetPlan.id,
          planVersionId: latestVersion?.id ?? subscription.planVersionId,
          status: 'ACTIVE',
          billingCycle: targetCycle,
          cancelAtPeriodEnd: false,
          cancelledAt: null,
          cancellationReason: null,
          graceEndsAt: null,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
          endsAt: periodEnd,
          nextBillingDate: subscription.autoRenew ? periodEnd : null,
        },
      });

      await this.limitsService.syncPlanModuleEntitlements(
        tx,
        subscription.organizationId,
        targetPlan.includedModules,
      );

      await tx.subscriptionHistory.create({
        data: {
          subscriptionId: subscription.id,
          organizationId: subscription.organizationId,
          eventType: 'PAYMENT_CAPTURED_ACTIVATION',
          previousStatus: subscription.status,
          newStatus: 'ACTIVE',
          previousPlanId: subscription.planId,
          newPlanId: targetPlan.id,
          previousCycle: subscription.billingCycle,
          newCycle: targetCycle,
          actorType: actorId ? 'USER' : 'WEBHOOK',
          actorId,
          actorEmail,
          paymentReference: providerPaymentId,
          reason: `Payment captured (${invoice.invoiceNumber})`,
        },
      });

      return {
        payment: updatedPayment,
        invoice,
        subscription: updatedSub,
        alreadyProcessed: false,
      };
    });
  }

  async handleWebhook(params: {
    gateway: PaymentGatewayType;
    rawBody: string;
    signature: string;
    webhookSecretOverride?: string;
    payload: {
      eventId: string;
      eventType: string;
      providerOrderId?: string;
      providerPaymentId?: string;
      failureReason?: string;
    };
  }) {
    const providerCfg =
      await this.prisma.paymentProviderConfiguration.findUnique({
        where: { gateway: params.gateway },
      });
    const secret =
      params.webhookSecretOverride ||
      (providerCfg?.encryptedCredentials
        ? this.getDecryptedCredentials(providerCfg.encryptedCredentials)
            .webhookSecret || 'mock_webhook_secret'
        : 'mock_webhook_secret');

    const adapter = this.gatewayRegistry.getAdapter(params.gateway);
    const valid = adapter.verifyWebhookSignature({
      rawBody: params.rawBody,
      signature: params.signature,
      webhookSecret: secret,
    });

    if (!valid) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const existing = await this.prisma.paymentWebhookEvent.findUnique({
      where: {
        gateway_providerEventId: {
          gateway: params.gateway,
          providerEventId: params.payload.eventId,
        },
      },
    });
    if (existing) {
      return { duplicate: true, event: existing };
    }

    const eventRecord = await this.prisma.paymentWebhookEvent.create({
      data: {
        gateway: params.gateway,
        providerEventId: params.payload.eventId,
        eventType: params.payload.eventType,
        providerOrderId: params.payload.providerOrderId ?? null,
        providerPaymentId: params.payload.providerPaymentId ?? null,
        signatureVerified: true,
        processingStatus: 'RECEIVED',
        payload: params.payload,
      },
    });

    if (
      params.payload.eventType === 'payment.captured' &&
      params.payload.providerOrderId &&
      params.payload.providerPaymentId
    ) {
      const payment = await this.prisma.subscriptionPayment.findUnique({
        where: { providerOrderId: params.payload.providerOrderId },
      });
      if (payment) {
        await this.finalizeCapturedPayment(
          payment.id,
          params.payload.providerPaymentId,
          null,
          'webhook',
        );
      }
    } else if (
      params.payload.eventType === 'payment.failed' &&
      params.payload.providerOrderId
    ) {
      await this.prisma.subscriptionPayment.updateMany({
        where: {
          providerOrderId: params.payload.providerOrderId,
          status: { in: ['CREATED', 'PENDING'] },
        },
        data: {
          status: 'FAILED',
          failureReason:
            params.payload.failureReason ?? 'Gateway payment failed',
        },
      });
    }

    const processed = await this.prisma.paymentWebhookEvent.update({
      where: { id: eventRecord.id },
      data: {
        processingStatus: 'PROCESSED',
        processedAt: new Date(),
      },
    });

    return { duplicate: false, event: processed };
  }

  async listPaymentsForOrganization(organizationId: string) {
    return this.prisma.subscriptionPayment.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      include: {
        invoice: {
          select: { id: true, invoiceNumber: true, totalAmount: true },
        },
        refunds: true,
      },
    });
  }

  async listAllPaymentsPlatform() {
    return this.prisma.subscriptionPayment.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        organization: { select: { id: true, name: true } },
        invoice: { select: { id: true, invoiceNumber: true } },
      },
    });
  }

  async requestRefund(dto: RequestRefundDto, actorId: string) {
    const payment = await this.prisma.subscriptionPayment.findUnique({
      where: { id: dto.paymentId },
      include: { refunds: true },
    });
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    if (!['CAPTURED', 'PARTIALLY_REFUNDED'].includes(payment.status)) {
      throw new BadRequestException(
        `Payment status ${payment.status} is not eligible for refund`,
      );
    }

    const alreadyRefunded = payment.refunds
      .filter((r) => r.status !== 'REJECTED' && r.status !== 'FAILED')
      .reduce((acc, r) => acc.add(r.amount), new Prisma.Decimal('0.00'));
    const requestedAmount = round2(new Prisma.Decimal(dto.amount.toFixed(2)));
    const remaining = payment.amount.sub(alreadyRefunded);

    if (requestedAmount.greaterThan(remaining)) {
      throw new BadRequestException(
        `Requested refund (${requestedAmount.toFixed(2)}) exceeds remaining refundable amount (${remaining.toFixed(2)})`,
      );
    }

    return this.prisma.subscriptionRefund.create({
      data: {
        paymentId: payment.id,
        invoiceId: payment.invoiceId,
        organizationId: payment.organizationId,
        status: 'REQUESTED',
        amount: requestedAmount,
        currencyCode: payment.currencyCode,
        reason: dto.reason.trim(),
        requestedById: actorId,
      },
    });
  }

  async approveAndProcessRefund(refundId: string, actorId: string) {
    const refund = await this.prisma.subscriptionRefund.findUnique({
      where: { id: refundId },
      include: { payment: true },
    });
    if (!refund) {
      throw new NotFoundException('Refund request not found');
    }
    if (refund.status !== 'REQUESTED') {
      throw new ConflictException(`Refund is already ${refund.status}`);
    }

    const providerCfg =
      await this.prisma.paymentProviderConfiguration.findUnique({
        where: { gateway: refund.payment.gateway },
      });
    const credentials = this.getDecryptedCredentials(
      providerCfg?.encryptedCredentials,
    );
    const adapter = this.gatewayRegistry.getAdapter(refund.payment.gateway);
    const gatewayRefund = await adapter.createRefund(
      {
        providerPaymentId:
          refund.payment.providerPaymentId ||
          refund.payment.providerOrderId ||
          '',
        amountMinorUnits: Math.round(Number(refund.amount.toFixed(2)) * 100),
        reason: refund.reason,
      },
      credentials,
    );

    return this.prisma.$transaction(async (tx) => {
      const updatedRefund = await tx.subscriptionRefund.update({
        where: { id: refundId },
        data: {
          status: 'PROCESSED',
          approvedById: actorId,
          providerRefundId: gatewayRefund.providerRefundId,
          processedAt: new Date(),
        },
      });

      const totalProcessed = await tx.subscriptionRefund.aggregate({
        where: { paymentId: refund.paymentId, status: 'PROCESSED' },
        _sum: { amount: true },
      });
      const refundedSum =
        totalProcessed._sum.amount ?? new Prisma.Decimal('0.00');
      const fullRefund = refundedSum.greaterThanOrEqualTo(
        refund.payment.amount,
      );

      await tx.subscriptionPayment.update({
        where: { id: refund.paymentId },
        data: {
          status: fullRefund ? 'REFUNDED' : 'PARTIALLY_REFUNDED',
        },
      });

      if (refund.invoiceId) {
        await tx.subscriptionInvoice.update({
          where: { id: refund.invoiceId },
          data: { status: 'CREDITED' },
        });
      }

      return updatedRefund;
    });
  }

  async listRefundsPlatform() {
    return this.prisma.subscriptionRefund.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        organization: { select: { id: true, name: true } },
        payment: { select: { id: true, gateway: true, amount: true } },
      },
    });
  }

  async getPlatformBillingDashboard() {
    const [
      statusCounts,
      capturedAgg,
      issuedOutstandingAgg,
      failedPaymentsCount,
      refundsAgg,
      activeSubscriptions,
    ] = await Promise.all([
      this.prisma.subscription.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      this.prisma.subscriptionPayment.aggregate({
        where: { status: 'CAPTURED' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.subscriptionInvoice.aggregate({
        where: {
          status: { in: ['ISSUED', 'PARTIALLY_PAID'] },
          isCreditNote: false,
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.prisma.subscriptionPayment.count({ where: { status: 'FAILED' } }),
      this.prisma.subscriptionRefund.aggregate({
        where: { status: 'PROCESSED' },
        _sum: { amount: true },
      }),
      this.prisma.subscription.findMany({
        where: { status: 'ACTIVE' },
        include: { plan: true },
      }),
    ]);

    let estimatedMrr = new Prisma.Decimal('0.00');
    for (const sub of activeSubscriptions) {
      if (sub.billingCycle === 'ANNUAL') {
        estimatedMrr = estimatedMrr.add(
          sub.plan.annualPrice.div(new Prisma.Decimal('12')),
        );
      } else {
        estimatedMrr = estimatedMrr.add(sub.plan.monthlyPrice);
      }
    }
    estimatedMrr = round2(estimatedMrr);
    const estimatedArr = round2(estimatedMrr.mul(new Prisma.Decimal('12')));

    return {
      subscriptionsByStatus: Object.fromEntries(
        statusCounts.map((s) => [s.status, s._count._all]),
      ),
      revenue: {
        estimatedMrr: estimatedMrr.toFixed(2),
        estimatedArr: estimatedArr.toFixed(2),
        collectedCashTotal: (
          capturedAgg._sum.amount ?? new Prisma.Decimal('0.00')
        ).toFixed(2),
        capturedPaymentsCount: capturedAgg._count._all,
        outstandingInvoicedTotal: (
          issuedOutstandingAgg._sum.totalAmount ?? new Prisma.Decimal('0.00')
        ).toFixed(2),
        outstandingInvoicesCount: issuedOutstandingAgg._count._all,
        failedPaymentsCount,
        refundedTotal: (
          refundsAgg._sum.amount ?? new Prisma.Decimal('0.00')
        ).toFixed(2),
      },
    };
  }
}
