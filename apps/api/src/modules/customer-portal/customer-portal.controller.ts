import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { PORTAL_PERMISSIONS } from '@optica/shared';
import { Public } from '../../common/decorators/security.decorators';
import {
  PortalRequestUser,
  RequirePortalPermissions,
} from './decorators/portal-security.decorators';
import {
  PortalBookAppointmentDto,
  PortalCancelAppointmentDto,
  PortalCreateSupportTicketDto,
  PortalFamilyRequestDto,
  PortalRescheduleAppointmentDto,
  PortalSupportReplyDto,
  PortalUpdateNotificationPreferencesDto,
  PortalUpdateProfileDto,
} from './dto/customer-portal.dto';
import { CustomerPortalAppointmentsService } from './customer-portal-appointments.service';
import { CustomerPortalDashboardService } from './customer-portal-dashboard.service';
import { CustomerPortalDocumentsService } from './customer-portal-documents.service';
import { CustomerPortalFamilyService } from './customer-portal-family.service';
import { CustomerPortalInvoicesService } from './customer-portal-invoices.service';
import { CustomerPortalLoyaltyService } from './customer-portal-loyalty.service';
import { CustomerPortalNotificationsService } from './customer-portal-notifications.service';
import { CustomerPortalOrdersService } from './customer-portal-orders.service';
import { CustomerPortalPrescriptionsService } from './customer-portal-prescriptions.service';
import { CustomerPortalProfileService } from './customer-portal-profile.service';
import { CustomerPortalSupportService } from './customer-portal-support.service';
import { CustomerPortalAuthGuard } from './guards/customer-portal-auth.guard';
import { CustomerPortalPermissionsGuard } from './guards/customer-portal-permissions.guard';

type PortalHttpRequest = Request & { portalUser?: PortalRequestUser };

@ApiTags('Customer Portal')
@ApiBearerAuth()
@Public()
@UseGuards(CustomerPortalAuthGuard, CustomerPortalPermissionsGuard)
@Controller('portal')
export class CustomerPortalController {
  constructor(
    private readonly dashboardService: CustomerPortalDashboardService,
    private readonly profileService: CustomerPortalProfileService,
    private readonly familyService: CustomerPortalFamilyService,
    private readonly prescriptionsService: CustomerPortalPrescriptionsService,
    private readonly appointmentsService: CustomerPortalAppointmentsService,
    private readonly ordersService: CustomerPortalOrdersService,
    private readonly invoicesService: CustomerPortalInvoicesService,
    private readonly documentsService: CustomerPortalDocumentsService,
    private readonly notificationsService: CustomerPortalNotificationsService,
    private readonly supportService: CustomerPortalSupportService,
    private readonly loyaltyService: CustomerPortalLoyaltyService,
  ) {}

  private ctx(req: PortalHttpRequest) {
    const u = req.portalUser!;
    return {
      portalAccountId: u.portalAccountId,
      organizationId: u.organizationId!,
      customerId: u.customerId!,
    };
  }

  @Get('dashboard')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.DASHBOARD_VIEW)
  getDashboard(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.dashboardService.getDashboard(organizationId, customerId);
  }

  @Get('profile')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.PROFILE_VIEW)
  getProfile(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.profileService.getProfile(organizationId, customerId);
  }

  @Patch('profile')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.PROFILE_UPDATE)
  updateProfile(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalUpdateProfileDto,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.profileService.updateProfile(organizationId, customerId, dto);
  }

  @Get('family')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.FAMILY_VIEW)
  getFamily(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.familyService.getFamily(organizationId, customerId);
  }

  @Post('family/requests')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.FAMILY_MANAGE)
  requestFamilyAddition(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalFamilyRequestDto,
  ) {
    const { organizationId, customerId, portalAccountId } = this.ctx(req);
    return this.familyService.requestFamilyAddition(
      organizationId,
      customerId,
      portalAccountId,
      dto,
    );
  }

  @Delete('family/:id')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.FAMILY_MANAGE)
  removeFamilyLink(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.familyService.removeFamilyLink(organizationId, customerId, id);
  }

  @Get('prescriptions')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.PRESCRIPTIONS_VIEW)
  listPrescriptions(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.prescriptionsService.listPrescriptions(
      organizationId,
      customerId,
    );
  }

  @Get('prescriptions/:id')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.PRESCRIPTIONS_VIEW)
  getPrescription(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.prescriptionsService.getPrescription(
      organizationId,
      customerId,
      id,
    );
  }

  @Get('branches')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.APPOINTMENTS_VIEW)
  listBranches(@Req() req: PortalHttpRequest) {
    const { organizationId } = this.ctx(req);
    return this.appointmentsService.listBranches(organizationId);
  }

  @Get('appointments')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.APPOINTMENTS_VIEW)
  listAppointments(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.appointmentsService.listAppointments(
      organizationId,
      customerId,
    );
  }

  @Post('appointments')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.APPOINTMENTS_REQUEST)
  bookAppointment(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalBookAppointmentDto,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.appointmentsService.bookAppointment(
      organizationId,
      customerId,
      dto,
    );
  }

  @Get('appointments/:id')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.APPOINTMENTS_VIEW)
  getAppointment(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.appointmentsService.getAppointment(
      organizationId,
      customerId,
      id,
    );
  }

  @Post('appointments/:id/cancel')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.APPOINTMENTS_CANCEL)
  cancelAppointment(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PortalCancelAppointmentDto,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.appointmentsService.cancelAppointment(
      organizationId,
      customerId,
      id,
      dto,
    );
  }

  @Post('appointments/:id/reschedule')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.APPOINTMENTS_REQUEST)
  rescheduleAppointment(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PortalRescheduleAppointmentDto,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.appointmentsService.rescheduleAppointment(
      organizationId,
      customerId,
      id,
      dto,
    );
  }

  @Get('orders')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.ORDERS_VIEW)
  listOrders(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.ordersService.listOrders(organizationId, customerId);
  }

  @Get('orders/:id')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.ORDERS_VIEW)
  getOrder(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.ordersService.getOrder(organizationId, customerId, id);
  }

  @Get('invoices')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.INVOICES_VIEW)
  listInvoices(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.invoicesService.listInvoices(organizationId, customerId);
  }

  @Get('invoices/:id')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.INVOICES_VIEW)
  getInvoice(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.invoicesService.getInvoice(organizationId, customerId, id);
  }

  @Get('payments')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.PAYMENTS_VIEW)
  listPayments(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.invoicesService.listPayments(organizationId, customerId);
  }

  @Get('documents/:id/access')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.DOCUMENTS_VIEW)
  requestDocumentAccess(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.documentsService.requestDocumentAccess(
      organizationId,
      customerId,
      id,
    );
  }

  @Get('documents/:id/stream')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.DOCUMENTS_VIEW)
  async streamDocument(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('x-document-access-token') tokenHeader: string | undefined,
    @Res() res: Response,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    const prepared = await this.documentsService.streamDocument({
      organizationId,
      customerId,
      documentId: id,
      token: tokenHeader ?? '',
      ipAddress: (req as unknown as { ip?: string }).ip,
    });
    res.setHeader('Content-Type', prepared.mimeType);
    res.setHeader('Content-Disposition', prepared.contentDisposition);
    res.setHeader('Content-Length', String(prepared.sizeBytes));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.on('close', () => {
      if (!res.writableEnded) prepared.stream.destroy();
    });
    prepared.stream.pipe(res);
  }

  @Get('notifications')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.NOTIFICATIONS_VIEW)
  listNotifications(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.notificationsService.listNotifications(
      organizationId,
      customerId,
    );
  }

  @Patch('notifications/:id/read')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.NOTIFICATIONS_MANAGE)
  markNotificationRead(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.notificationsService.markRead(organizationId, customerId, id);
  }

  @Post('notifications/read-all')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.NOTIFICATIONS_MANAGE)
  markAllNotificationsRead(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.notificationsService.markAllRead(organizationId, customerId);
  }

  @Get('notification-preferences')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.NOTIFICATIONS_VIEW)
  getNotificationPreferences(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.notificationsService.getPreferences(organizationId, customerId);
  }

  @Patch('notification-preferences')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.NOTIFICATIONS_MANAGE)
  updateNotificationPreferences(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalUpdateNotificationPreferencesDto,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.notificationsService.updatePreferences(
      organizationId,
      customerId,
      dto,
    );
  }

  @Get('support')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.SUPPORT_VIEW)
  listSupportTickets(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId, portalAccountId } = this.ctx(req);
    return this.supportService.listTickets(
      organizationId,
      customerId,
      portalAccountId,
    );
  }

  @Post('support')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.SUPPORT_CREATE)
  createSupportTicket(
    @Req() req: PortalHttpRequest,
    @Body() dto: PortalCreateSupportTicketDto,
  ) {
    const { organizationId, customerId, portalAccountId } = this.ctx(req);
    return this.supportService.createTicket(
      organizationId,
      customerId,
      portalAccountId,
      dto,
    );
  }

  @Get('support/:id')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.SUPPORT_VIEW)
  getSupportTicket(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId, portalAccountId } = this.ctx(req);
    return this.supportService.getTicket(
      organizationId,
      customerId,
      portalAccountId,
      id,
    );
  }

  @Post('support/:id/messages')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.SUPPORT_CREATE)
  replySupportTicket(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PortalSupportReplyDto,
  ) {
    const { organizationId, customerId, portalAccountId } = this.ctx(req);
    return this.supportService.addMessage(
      organizationId,
      customerId,
      portalAccountId,
      id,
      dto,
    );
  }

  @Get('loyalty')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.LOYALTY_VIEW)
  getLoyaltyOverview(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.loyaltyService.getLoyaltyOverview(organizationId, customerId);
  }

  @Get('loyalty/points')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.LOYALTY_VIEW)
  getLoyaltyPoints(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.loyaltyService.listPointsHistory(organizationId, customerId);
  }

  @Get('loyalty/rewards')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.LOYALTY_VIEW)
  getLoyaltyRewards(@Req() req: PortalHttpRequest) {
    const { organizationId } = this.ctx(req);
    return this.loyaltyService.listRewards(organizationId);
  }

  @Post('loyalty/rewards/:id/redeem')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.LOYALTY_REDEEM)
  redeemLoyaltyReward(
    @Req() req: PortalHttpRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const { organizationId, customerId } = this.ctx(req);
    return this.loyaltyService.redeemReward(organizationId, customerId, id);
  }

  @Get('loyalty/coupons')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.LOYALTY_VIEW)
  getLoyaltyCoupons(@Req() req: PortalHttpRequest) {
    const { organizationId } = this.ctx(req);
    return this.loyaltyService.listCoupons(organizationId);
  }

  @Get('loyalty/referrals')
  @RequirePortalPermissions(PORTAL_PERMISSIONS.LOYALTY_VIEW)
  getLoyaltyReferrals(@Req() req: PortalHttpRequest) {
    const { organizationId, customerId } = this.ctx(req);
    return this.loyaltyService.listReferrals(organizationId, customerId);
  }
}
