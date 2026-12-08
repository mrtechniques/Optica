import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PlatformAuthGuard } from '../platform/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../platform/guards/platform-permissions.guard';
import { PlatformRolesGuard } from '../platform/guards/platform-roles.guard';
import { PaymentGatewayRegistry } from './gateways/payment-gateway.registry';
import { PlatformSubscriptionsController } from './platform-subscriptions.controller';
import { SubscriptionBillingService } from './subscription-billing.service';
import { SubscriptionInvoicesService } from './subscription-invoices.service';
import { SubscriptionLimitsService } from './subscription-limits.service';
import { SubscriptionPlansService } from './subscription-plans.service';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [SubscriptionsController, PlatformSubscriptionsController],
  providers: [
    PlatformAuthGuard,
    PlatformRolesGuard,
    PlatformPermissionsGuard,
    PaymentGatewayRegistry,
    SubscriptionPlansService,
    SubscriptionLimitsService,
    SubscriptionInvoicesService,
    SubscriptionBillingService,
    SubscriptionsService,
  ],
  exports: [
    SubscriptionPlansService,
    SubscriptionLimitsService,
    SubscriptionInvoicesService,
    SubscriptionBillingService,
    SubscriptionsService,
  ],
})
export class SubscriptionsModule {}
