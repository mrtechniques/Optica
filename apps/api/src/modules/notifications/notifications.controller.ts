import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  NotificationChannel,
  NotificationStatus,
  ProviderAdapterType,
} from '@prisma/client';
import {
  type FullTenantContext,
  Public,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CancelScheduleDto,
  CreateScheduleDto,
  CreateSuppressionDto,
  CreateTemplateDto,
  PreviewTemplateDto,
  SendNotificationDto,
  UpdatePreferenceDto,
  UpdateTemplateDto,
  UpsertAutomationRuleDto,
  UpsertProviderConfigDto,
} from './dto/notifications.dto';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { NotificationPreferencesService } from './notification-preferences.service';
import { NotificationProviderService } from './notification-provider.service';
import { NotificationSchedulerService } from './notification-scheduler.service';
import { NotificationTemplateService } from './notification-template.service';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications & Communication')
@ApiBearerAuth()
@RequireModule(OPTICA_MODULE_KEYS.NOTIFICATIONS)
@Controller('notifications')
export class NotificationsController {
  constructor(
    private readonly notificationsService: NotificationsService,
    private readonly templateService: NotificationTemplateService,
    private readonly preferencesService: NotificationPreferencesService,
    private readonly providerService: NotificationProviderService,
    private readonly dispatcherService: NotificationDispatcherService,
    private readonly schedulerService: NotificationSchedulerService,
  ) {}

  // ---------------------------------------------------------------------------
  // Setup & Dashboard Stats
  // ---------------------------------------------------------------------------
  @Post('setup')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_TEMPLATES)
  @ApiOperation({
    summary: 'Seed default notification templates and automation rules',
  })
  setup(@TenantContext() ctx: FullTenantContext) {
    return this.notificationsService.setupNotifications(
      ctx.organizationId,
      ctx.userId,
    );
  }

  @Get('stats')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_HISTORY)
  @ApiOperation({ summary: 'Get notification channel & delivery statistics' })
  getStats(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.dispatcherService.getStats(ctx.organizationId, branchId);
  }

  @Get('queue-status')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_DELIVERY_LOGS)
  @ApiOperation({ summary: 'Get notification queue and retry counts' })
  getQueueStatus(@TenantContext() ctx: FullTenantContext) {
    return this.schedulerService.getQueueStatus(ctx.organizationId);
  }

  @Post('queue/process')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_RETRY_DELIVERY)
  @ApiOperation({
    summary: 'Process due scheduled reminders and pending retries',
  })
  async processQueue(@TenantContext() ctx: FullTenantContext) {
    const schedules = await this.schedulerService.processDueSchedules(
      ctx.organizationId,
    );
    const retries = await this.schedulerService.processDueRetries(
      ctx.organizationId,
    );
    return { schedules, retries };
  }

  // ---------------------------------------------------------------------------
  // In-App Inbox
  // ---------------------------------------------------------------------------
  @Get('inbox')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_INBOX)
  @ApiOperation({
    summary: 'Get authenticated user in-app notifications & unread count',
  })
  getInbox(
    @TenantContext() ctx: FullTenantContext,
    @Query('unreadOnly') unreadOnly?: string,
  ) {
    return this.dispatcherService.getInbox(
      ctx.organizationId,
      ctx.userId,
      unreadOnly === 'true',
    );
  }

  @Post('inbox/:id/read')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_INBOX)
  @ApiOperation({ summary: 'Mark an in-app notification as read' })
  markAsRead(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.dispatcherService.markAsRead(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  @Post('inbox/read-all')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_INBOX)
  @ApiOperation({
    summary: 'Mark all in-app notifications as read for current user',
  })
  markAllAsRead(@TenantContext() ctx: FullTenantContext) {
    return this.dispatcherService.markAllAsRead(ctx.organizationId, ctx.userId);
  }

  // ---------------------------------------------------------------------------
  // Send, History & Delivery Logs
  // ---------------------------------------------------------------------------
  @Post('send')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_SEND)
  @ApiOperation({
    summary: 'Send or queue a notification through the central engine',
  })
  send(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: SendNotificationDto,
  ) {
    return this.dispatcherService.sendNotification(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('history')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_HISTORY)
  @ApiOperation({ summary: 'List organization notification history' })
  history(
    @TenantContext() ctx: FullTenantContext,
    @Query('channel') channel?: NotificationChannel,
    @Query('status') status?: NotificationStatus,
    @Query('branchId') branchId?: string,
    @Query('search') search?: string,
  ) {
    return this.dispatcherService.listHistory(ctx.organizationId, {
      channel,
      status,
      branchId,
      search,
    });
  }

  @Get('delivery-logs')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_DELIVERY_LOGS)
  @ApiOperation({ summary: 'List provider delivery attempt logs' })
  deliveryLogs(@TenantContext() ctx: FullTenantContext) {
    return this.dispatcherService.getDeliveryLogs(ctx.organizationId);
  }

  @Post(':id/retry')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_RETRY_DELIVERY)
  @ApiOperation({ summary: 'Manually retry a failed notification' })
  retry(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.dispatcherService.retryNotification(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  // ---------------------------------------------------------------------------
  // Templates
  // ---------------------------------------------------------------------------
  @Get('templates')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_HISTORY)
  @ApiOperation({ summary: 'List notification templates' })
  listTemplates(
    @TenantContext() ctx: FullTenantContext,
    @Query('channel') channel?: NotificationChannel,
    @Query('eventKey') eventKey?: string,
  ) {
    return this.templateService.listTemplates(ctx.organizationId, {
      channel,
      eventKey,
    });
  }

  @Get('templates/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_HISTORY)
  @ApiOperation({ summary: 'Get template details and version history' })
  getTemplate(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.templateService.getTemplate(ctx.organizationId, id);
  }

  @Post('templates')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_TEMPLATES)
  @ApiOperation({ summary: 'Create a notification template' })
  createTemplate(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateTemplateDto,
  ) {
    return this.templateService.createTemplate(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Patch('templates/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_TEMPLATES)
  @ApiOperation({
    summary: 'Update a notification template (creates new version)',
  })
  updateTemplate(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTemplateDto,
  ) {
    return this.templateService.updateTemplate(
      ctx.organizationId,
      ctx.userId,
      id,
      dto,
    );
  }

  @Post('templates/:id/approve')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_APPROVE_TEMPLATES)
  @ApiOperation({ summary: 'Approve a notification template' })
  approveTemplate(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.templateService.approveTemplate(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  @Post('templates/preview')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_TEMPLATES)
  @ApiOperation({ summary: 'Safely preview rendered template output' })
  previewTemplate(@Body() dto: PreviewTemplateDto) {
    return this.templateService.previewTemplate(dto);
  }

  // ---------------------------------------------------------------------------
  // Providers
  // ---------------------------------------------------------------------------
  @Get('providers')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_PROVIDERS)
  @ApiOperation({
    summary: 'List channel provider configurations (secrets redacted)',
  })
  listProviders(@TenantContext() ctx: FullTenantContext) {
    return this.providerService.listProviders(ctx.organizationId);
  }

  @Post('providers')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_PROVIDERS)
  @ApiOperation({
    summary: 'Configure a channel provider with encrypted credentials',
  })
  upsertProvider(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: UpsertProviderConfigDto,
  ) {
    return this.providerService.upsertProvider(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Post('providers/:id/test')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_PROVIDERS)
  @ApiOperation({
    summary: 'Test provider connectivity without exposing secrets',
  })
  testProvider(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.providerService.testProvider(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  // ---------------------------------------------------------------------------
  // Preferences, Suppressions & Automation Rules
  // ---------------------------------------------------------------------------
  @Get('preferences')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_VIEW_INBOX)
  @ApiOperation({ summary: 'List current user notification preferences' })
  listPreferences(@TenantContext() ctx: FullTenantContext) {
    return this.preferencesService.listUserPreferences(
      ctx.organizationId,
      ctx.userId,
    );
  }

  @Post('preferences')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_PREFERENCES)
  @ApiOperation({ summary: 'Update current user notification preference' })
  upsertPreference(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: UpdatePreferenceDto,
  ) {
    return this.preferencesService.upsertUserPreference(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('suppressions')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_PREFERENCES)
  @ApiOperation({ summary: 'List suppressed contacts' })
  listSuppressions(@TenantContext() ctx: FullTenantContext) {
    return this.preferencesService.listSuppressions(ctx.organizationId);
  }

  @Post('suppressions')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_PREFERENCES)
  @ApiOperation({ summary: 'Suppress a contact on a channel' })
  addSuppression(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateSuppressionDto,
  ) {
    return this.preferencesService.addSuppression(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('automation-rules')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_AUTOMATION)
  @ApiOperation({ summary: 'List event-to-notification automation rules' })
  listAutomationRules(@TenantContext() ctx: FullTenantContext) {
    return this.preferencesService.listAutomationRules(ctx.organizationId);
  }

  @Post('automation-rules')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_AUTOMATION)
  @ApiOperation({ summary: 'Create or update an automation rule' })
  upsertAutomationRule(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: UpsertAutomationRuleDto,
  ) {
    return this.preferencesService.upsertAutomationRule(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  // ---------------------------------------------------------------------------
  // Scheduled Notifications
  // ---------------------------------------------------------------------------
  @Get('scheduled')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_SCHEDULES)
  @ApiOperation({ summary: 'List scheduled notifications and reminders' })
  listSchedules(
    @TenantContext() ctx: FullTenantContext,
    @Query('status') status?: string,
  ) {
    return this.schedulerService.listSchedules(ctx.organizationId, status);
  }

  @Get('scheduled/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_SCHEDULES)
  @ApiOperation({ summary: 'Get scheduled notification details' })
  getSchedule(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulerService.getSchedule(ctx.organizationId, id);
  }

  @Post('scheduled')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_SCHEDULES)
  @ApiOperation({ summary: 'Schedule a delayed notification or reminder' })
  createSchedule(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateScheduleDto,
  ) {
    return this.schedulerService.scheduleNotification(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Post('scheduled/:id/cancel')
  @RequirePermissions(OPTICA_PERMISSIONS.NOTIFICATIONS_MANAGE_SCHEDULES)
  @ApiOperation({ summary: 'Cancel a scheduled notification' })
  cancelSchedule(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelScheduleDto,
  ) {
    return this.schedulerService.cancelSchedule(
      ctx.organizationId,
      ctx.userId,
      id,
      dto.reason,
    );
  }

  // ---------------------------------------------------------------------------
  // Provider Webhooks (Signature-verified, replay-protected)
  // ---------------------------------------------------------------------------
  @Public()
  @Post('webhooks/:adapterType')
  @ApiOperation({
    summary:
      'Ingest provider delivery webhook with HMAC signature verification',
  })
  ingestWebhook(
    @Param('adapterType') adapterType: ProviderAdapterType,
    @Headers('x-optica-signature') signatureHeader: string | undefined,
    @Body()
    payload: {
      eventId: string;
      eventType: string;
      providerMessageId: string;
      status: 'DELIVERED' | 'READ' | 'FAILED';
      failureReason?: string;
    },
  ) {
    return this.dispatcherService.processWebhook(
      adapterType,
      signatureHeader,
      JSON.stringify(payload),
      payload,
    );
  }
}
