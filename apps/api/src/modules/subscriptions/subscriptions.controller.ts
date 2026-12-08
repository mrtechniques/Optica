import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { PaymentGatewayType } from '@prisma/client';
import type { Request, Response } from 'express';
import { CONTEXT_HEADERS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type AuthenticatedUser,
  CurrentUser,
  type FullTenantContext,
  Public,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CancelSubscriptionDto,
  ChangePlanPreviewDto,
  StartSubscriptionCheckoutDto,
  UpdateBillingDetailsDto,
  VerifyPaymentDto,
} from './dto/subscriptions.dto';
import { SubscriptionBillingService } from './subscription-billing.service';
import { SubscriptionInvoicesService } from './subscription-invoices.service';
import { SubscriptionPlansService } from './subscription-plans.service';
import { SubscriptionsService } from './subscriptions.service';

@ApiTags('Subscriptions & Billing')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly plansService: SubscriptionPlansService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly billingService: SubscriptionBillingService,
    private readonly invoicesService: SubscriptionInvoicesService,
  ) {}

  @Get('plans')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  listPlans() {
    return this.plansService.listPublicPlans();
  }

  @Get('me')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  getMySubscription(@TenantContext() context: FullTenantContext) {
    return this.subscriptionsService.getMySubscription(context.organizationId);
  }

  @Get('history')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  getHistory(@TenantContext() context: FullTenantContext) {
    return this.subscriptionsService.getHistory(context.organizationId);
  }

  @Post('preview-change')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  previewPlanChange(
    @TenantContext() context: FullTenantContext,
    @Body() dto: ChangePlanPreviewDto,
  ) {
    return this.subscriptionsService.previewPlanChange(
      context.organizationId,
      dto,
    );
  }

  @Post('checkout')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  startCheckout(
    @TenantContext() context: FullTenantContext,
    @Body() dto: StartSubscriptionCheckoutDto,
  ) {
    return this.billingService.createCheckoutOrder(context.organizationId, dto);
  }

  @Post('verify-payment')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  verifyPayment(
    @TenantContext() context: FullTenantContext,
    @Body() dto: VerifyPaymentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.billingService.verifyAndCapturePayment(
      context.organizationId,
      dto,
      user.userId,
      user.email,
    );
  }

  @Post('cancel')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  cancelSubscription(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CancelSubscriptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.subscriptionsService.cancelSubscription(
      context.organizationId,
      dto,
      user.userId,
      user.email,
    );
  }

  @Patch('billing-details')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_UPDATE)
  updateBillingDetails(
    @TenantContext() context: FullTenantContext,
    @Body() dto: UpdateBillingDetailsDto,
  ) {
    return this.subscriptionsService.updateBillingDetails(
      context.organizationId,
      dto,
    );
  }

  @Get('invoices')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  listInvoices(@TenantContext() context: FullTenantContext) {
    return this.invoicesService.listForOrganization(context.organizationId);
  }

  @Get('invoices/:invoiceId')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  getInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.invoicesService.getForOrganization(
      context.organizationId,
      invoiceId,
    );
  }

  @Get('invoices/:invoiceId/print')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  async printInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Res() res: Response,
  ) {
    const invoice = await this.invoicesService.getForOrganization(
      context.organizationId,
      invoiceId,
    );
    const html = this.invoicesService.renderPrintableHtml(invoice);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(html);
  }

  @Get('payments')
  @RequirePermissions(OPTICA_PERMISSIONS.ORGANIZATION_READ)
  listPayments(@TenantContext() context: FullTenantContext) {
    return this.billingService.listPaymentsForOrganization(
      context.organizationId,
    );
  }

  @Public()
  @Post('webhooks/:gateway')
  handleWebhook(
    @Param('gateway') gateway: string,
    @Headers('x-webhook-signature') signature: string | undefined,
    @Body()
    body: {
      eventId?: string;
      eventType?: string;
      providerOrderId?: string;
      providerPaymentId?: string;
      failureReason?: string;
    },
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    const gw = gateway.toUpperCase() as PaymentGatewayType;
    const rawBody = req.rawBody
      ? req.rawBody.toString('utf8')
      : JSON.stringify(body);
    return this.billingService.handleWebhook({
      gateway: gw,
      rawBody,
      signature: signature ?? '',
      payload: {
        eventId: body.eventId ?? '',
        eventType: body.eventType ?? '',
        providerOrderId: body.providerOrderId,
        providerPaymentId: body.providerPaymentId,
        failureReason: body.failureReason,
      },
    });
  }
}
