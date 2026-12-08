import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PLATFORM_PERMISSIONS } from '@optica/shared';
import { Public } from '../../common/decorators/security.decorators';
import {
  PlatformRequestUser,
  RequirePlatformPermissions,
} from '../platform/decorators/platform-security.decorators';
import { PlatformAuthGuard } from '../platform/guards/platform-auth.guard';
import { PlatformPermissionsGuard } from '../platform/guards/platform-permissions.guard';
import { PlatformRolesGuard } from '../platform/guards/platform-roles.guard';
import {
  ConfigurePaymentProviderDto,
  CreateSubscriptionPlanDto,
  ExtendTrialDto,
  RequestRefundDto,
  UpdateBillingConfigDto,
  UpdateSubscriptionPlanDto,
} from './dto/subscriptions.dto';
import { SubscriptionBillingService } from './subscription-billing.service';
import { SubscriptionInvoicesService } from './subscription-invoices.service';
import { SubscriptionPlansService } from './subscription-plans.service';
import { SubscriptionsService } from './subscriptions.service';

type PlatformHttpRequest = Request & { platformAdmin?: PlatformRequestUser };

@ApiTags('Platform Subscriptions & Billing')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform/subscriptions')
export class PlatformSubscriptionsController {
  constructor(
    private readonly plansService: SubscriptionPlansService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly billingService: SubscriptionBillingService,
    private readonly invoicesService: SubscriptionInvoicesService,
  ) {}

  @Get('dashboard')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  getDashboard() {
    return this.billingService.getPlatformBillingDashboard();
  }

  @Get('list')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  listSubscriptions() {
    return this.subscriptionsService.listAllPlatformSubscriptions();
  }

  @Get('plans')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  listPlans() {
    return this.plansService.listAllPlans();
  }

  @Get('plans/:id')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  getPlan(@Param('id', ParseUUIDPipe) id: string) {
    return this.plansService.getPlanById(id);
  }

  @Post('plans')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.PLANS_MANAGE)
  createPlan(
    @Body() dto: CreateSubscriptionPlanDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.plansService.createPlan(dto, req.platformAdmin!.id);
  }

  @Patch('plans/:id')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.PLANS_MANAGE)
  updatePlan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSubscriptionPlanDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.plansService.updatePlan(id, dto, req.platformAdmin!.id);
  }

  @Post('organizations/:organizationId/extend-trial')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_MANAGE)
  extendTrial(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: ExtendTrialDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.subscriptionsService.extendTrial(
      organizationId,
      dto,
      req.platformAdmin!.id,
      req.platformAdmin!.email,
    );
  }

  @Post('organizations/:organizationId/renew')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_MANAGE)
  renewOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() body: { periodKey: string },
    @Req() req: PlatformHttpRequest,
  ) {
    return this.subscriptionsService.renewForPeriod(
      organizationId,
      body.periodKey,
      req.platformAdmin!.id,
      req.platformAdmin!.email,
    );
  }

  @Get('invoices')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.BILLING_INVOICES_VIEW)
  listInvoices(@Query('status') status?: string) {
    return this.invoicesService.listAllPlatform(status);
  }

  @Get('payments')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  listPayments() {
    return this.billingService.listAllPaymentsPlatform();
  }

  @Get('refunds')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  listRefunds() {
    return this.billingService.listRefundsPlatform();
  }

  @Post('refunds')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_MANAGE)
  requestRefund(
    @Body() dto: RequestRefundDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.billingService.requestRefund(dto, req.platformAdmin!.id);
  }

  @Post('refunds/:id/approve')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.REFUNDS_APPROVE)
  approveRefund(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.billingService.approveAndProcessRefund(
      id,
      req.platformAdmin!.id,
    );
  }

  @Get('settings')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUBSCRIPTIONS_VIEW)
  async getSettings() {
    const [config, providers] = await Promise.all([
      this.billingService.getBillingConfig(),
      this.billingService.listPaymentProvidersSafe(),
    ]);
    return { config, providers };
  }

  @Patch('settings')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.BILLING_SETTINGS_MANAGE)
  updateSettings(
    @Body() dto: UpdateBillingConfigDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.billingService.updateBillingConfig(dto, req.platformAdmin!.id);
  }

  @Post('providers')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.BILLING_SETTINGS_MANAGE)
  configureProvider(
    @Body() dto: ConfigurePaymentProviderDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.billingService.configurePaymentProvider(
      dto,
      req.platformAdmin!.id,
    );
  }
}
