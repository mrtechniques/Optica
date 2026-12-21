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
  PlatformPublic,
  PlatformRequestUser,
  RequirePlatformPermissions,
} from './decorators/platform-security.decorators';
import {
  CreatePlatformAdminInviteDto,
  CreatePlatformModuleDto,
  CreateSupportAccessRequestDto,
  OrganizationStatusActionDto,
  PlatformAcceptInviteDto,
  PlatformBootstrapDto,
  PlatformLoginDto,
  PlatformRefreshDto,
  ProvisionOrganizationDto,
  QueryPlatformAuditLogsDto,
  QueryPlatformOrganizationsDto,
  SupportRequestDecisionDto,
  SuspendPlatformAdminDto,
  ToggleOrgModuleEntitlementDto,
  UpdateOrganizationPlatformDto,
  UpdatePlatformAdminRoleDto,
  UpdatePlatformModuleDto,
  UpdatePlatformSettingsDto,
} from './dto/platform.dto';
import { PlatformAuthGuard } from './guards/platform-auth.guard';
import { PlatformPermissionsGuard } from './guards/platform-permissions.guard';
import { PlatformRolesGuard } from './guards/platform-roles.guard';
import { PlatformAdminsService } from './platform-admins.service';
import { PlatformAnalyticsService } from './platform-analytics.service';
import { PlatformAuditService } from './platform-audit.service';
import { PlatformAuthService } from './platform-auth.service';
import { PlatformHealthService } from './platform-health.service';
import { QueueHealthService } from '../../infrastructure/queue/queue-health.service';
import { QueueRegistryService } from '../../infrastructure/queue/queue-registry.service';
import { PlatformModulesService } from './platform-modules.service';
import { PlatformOrganizationsService } from './platform-organizations.service';
import { PlatformSettingsService } from './platform-settings.service';
import { PlatformSupportService } from './platform-support.service';

type PlatformHttpRequest = Request & { platformAdmin?: PlatformRequestUser };

@ApiTags('Platform Administration')
@ApiBearerAuth()
@Public()
@UseGuards(PlatformAuthGuard, PlatformRolesGuard, PlatformPermissionsGuard)
@Controller('platform')
export class PlatformController {
  constructor(
    private readonly authService: PlatformAuthService,
    private readonly organizationsService: PlatformOrganizationsService,
    private readonly adminsService: PlatformAdminsService,
    private readonly modulesService: PlatformModulesService,
    private readonly settingsService: PlatformSettingsService,
    private readonly healthService: PlatformHealthService,
    private readonly queueHealthService: QueueHealthService,
    private readonly queueRegistryService: QueueRegistryService,
    private readonly supportService: PlatformSupportService,
    private readonly auditService: PlatformAuditService,
    private readonly analyticsService: PlatformAnalyticsService,
  ) {}

  private getMeta(req: PlatformHttpRequest) {
    return {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    };
  }

  private getActor(req: PlatformHttpRequest): PlatformRequestUser {
    return req.platformAdmin!;
  }

  // ---------------------------------------------------------------------------
  // PLATFORM AUTH
  // ---------------------------------------------------------------------------

  @PlatformPublic()
  @Get('auth/bootstrap-status')
  getBootstrapStatus() {
    return this.authService.getBootstrapStatus();
  }

  @PlatformPublic()
  @Post('auth/bootstrap')
  bootstrap(
    @Body() dto: PlatformBootstrapDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.authService.bootstrap(dto, this.getMeta(req));
  }

  @PlatformPublic()
  @Post('auth/login')
  login(@Body() dto: PlatformLoginDto, @Req() req: PlatformHttpRequest) {
    return this.authService.login(dto, this.getMeta(req));
  }

  @PlatformPublic()
  @Post('auth/refresh')
  refresh(@Body() dto: PlatformRefreshDto, @Req() req: PlatformHttpRequest) {
    return this.authService.refresh(dto, this.getMeta(req));
  }

  @PlatformPublic()
  @Post('auth/accept-invite')
  acceptInvite(
    @Body() dto: PlatformAcceptInviteDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.authService.acceptInvitation(dto, this.getMeta(req));
  }

  @Post('auth/logout')
  logout(@Req() req: PlatformHttpRequest) {
    return this.authService.logout(this.getActor(req), this.getMeta(req));
  }

  @Get('auth/me')
  me(@Req() req: PlatformHttpRequest) {
    return this.authService.getMe(this.getActor(req));
  }

  // ---------------------------------------------------------------------------
  // DASHBOARD & ANALYTICS
  // ---------------------------------------------------------------------------

  @Get('dashboard')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.DASHBOARD_VIEW)
  getDashboard() {
    return this.analyticsService.getDashboardSummary();
  }

  @Get('analytics')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ANALYTICS_VIEW)
  getAnalytics() {
    return this.analyticsService.getPlatformAnalytics();
  }

  // ---------------------------------------------------------------------------
  // ORGANIZATIONS
  // ---------------------------------------------------------------------------

  @Get('organizations')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW)
  listOrganizations(@Query() query: QueryPlatformOrganizationsDto) {
    return this.organizationsService.list(query);
  }

  @Post('organizations')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_CREATE)
  provisionOrganization(
    @Body() dto: ProvisionOrganizationDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.organizationsService.provision(
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Get('organizations/:organizationId')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW)
  getOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ) {
    return this.organizationsService.getById(organizationId);
  }

  @Patch('organizations/:organizationId')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_UPDATE)
  updateOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: UpdateOrganizationPlatformDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.organizationsService.update(
      organizationId,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('organizations/:organizationId/suspend')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_SUSPEND)
  suspendOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: OrganizationStatusActionDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.organizationsService.suspend(
      organizationId,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('organizations/:organizationId/reactivate')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_REACTIVATE)
  reactivateOrganization(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: OrganizationStatusActionDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.organizationsService.reactivate(
      organizationId,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Get('organizations/:organizationId/history')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ORGANIZATIONS_VIEW)
  getOrganizationHistory(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ) {
    return this.organizationsService.getStatusHistory(organizationId);
  }

  @Get('organizations/:organizationId/modules')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.MODULES_VIEW)
  getOrganizationModules(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
  ) {
    return this.modulesService.getOrganizationModules(organizationId);
  }

  @Post('organizations/:organizationId/modules/grant')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ENTITLEMENTS_MANAGE)
  grantOrganizationModule(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: ToggleOrgModuleEntitlementDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.modulesService.setOrganizationModuleEntitlement(
      organizationId,
      dto,
      true,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('organizations/:organizationId/modules/revoke')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ENTITLEMENTS_MANAGE)
  revokeOrganizationModule(
    @Param('organizationId', ParseUUIDPipe) organizationId: string,
    @Body() dto: ToggleOrgModuleEntitlementDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.modulesService.setOrganizationModuleEntitlement(
      organizationId,
      dto,
      false,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  // ---------------------------------------------------------------------------
  // PLATFORM ADMINISTRATORS
  // ---------------------------------------------------------------------------

  @Get('administrators')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_VIEW)
  listAdmins() {
    return this.adminsService.list();
  }

  @Post('administrators/invite')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_INVITE)
  inviteAdmin(
    @Body() dto: CreatePlatformAdminInviteDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.adminsService.invite(
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Get('administrators/:id')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_VIEW)
  getAdmin(@Param('id', ParseUUIDPipe) id: string) {
    return this.adminsService.getById(id);
  }

  @Patch('administrators/:id/role')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_MANAGE_ROLES)
  updateAdminRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformAdminRoleDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.adminsService.updateRole(
      id,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('administrators/:id/suspend')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_SUSPEND)
  suspendAdmin(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SuspendPlatformAdminDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.adminsService.suspend(
      id,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('administrators/:id/reactivate')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_SUSPEND)
  reactivateAdmin(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.adminsService.reactivate(
      id,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('administrators/:id/revoke-sessions')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.ADMINS_SUSPEND)
  revokeAdminSessions(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.adminsService.revokeAllSessions(
      id,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  // ---------------------------------------------------------------------------
  // PLATFORM MODULES CATALOGUE
  // ---------------------------------------------------------------------------

  @Get('modules')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.MODULES_VIEW)
  listModules() {
    return this.modulesService.listModules();
  }

  @Post('modules')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.MODULES_MANAGE)
  createModule(
    @Body() dto: CreatePlatformModuleDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.modulesService.createModule(
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Patch('modules/:id')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.MODULES_MANAGE)
  updateModule(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePlatformModuleDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.modulesService.updateModule(
      id,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Get('modules/:id/organizations')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.MODULES_VIEW)
  getModuleOrganizations(@Param('id', ParseUUIDPipe) id: string) {
    return this.modulesService.getModuleOrganizations(id);
  }

  // ---------------------------------------------------------------------------
  // SETTINGS, HEALTH, AUDIT LOGS & SUPPORT ACCESS
  // ---------------------------------------------------------------------------

  @Get('settings')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SETTINGS_VIEW)
  getSettings() {
    return this.settingsService.getSettings();
  }

  @Patch('settings')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SETTINGS_UPDATE)
  updateSettings(
    @Body() dto: UpdatePlatformSettingsDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.settingsService.updateSettings(
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Get('system-health')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  getSystemHealth() {
    return this.healthService.getSystemHealth();
  }

  @Get('queues/health')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  getQueueHealth() {
    return this.queueHealthService.getHealthSummary();
  }

  @Get('queues/:queueName/failed')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.HEALTH_VIEW)
  getFailedQueueJobs(
    @Param('queueName') queueName: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const validQueue =
      this.queueRegistryService.assertValidQueueName(queueName);
    return this.queueRegistryService.getFailedJobs(
      validQueue,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get('audit-logs')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.AUDIT_VIEW)
  listAuditLogs(@Query() query: QueryPlatformAuditLogsDto) {
    return this.auditService.list(query);
  }

  @Get('audit-logs/:id')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.AUDIT_VIEW)
  getAuditLog(@Param('id', ParseUUIDPipe) id: string) {
    return this.auditService.getById(id);
  }

  @Get('support-access/requests')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUPPORT_VIEW)
  listSupportRequests(@Query('status') status?: string) {
    return this.supportService.list(status);
  }

  @Post('support-access/requests')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUPPORT_REQUEST)
  createSupportRequest(
    @Body() dto: CreateSupportAccessRequestDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.supportService.createRequest(
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('support-access/requests/:id/approve')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUPPORT_APPROVE)
  approveSupportRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupportRequestDecisionDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.supportService.approve(
      id,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('support-access/requests/:id/reject')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUPPORT_APPROVE)
  rejectSupportRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupportRequestDecisionDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.supportService.reject(
      id,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Post('support-access/requests/:id/terminate')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUPPORT_TERMINATE)
  terminateSupportRequest(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SupportRequestDecisionDto,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.supportService.terminate(
      id,
      dto,
      this.getActor(req),
      this.getMeta(req),
    );
  }

  @Get('support-access/requests/:id/inspect')
  @RequirePlatformPermissions(PLATFORM_PERMISSIONS.SUPPORT_VIEW)
  inspectSupportSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: PlatformHttpRequest,
  ) {
    return this.supportService.inspectScopedOrganization(
      id,
      this.getActor(req),
      this.getMeta(req),
    );
  }
}
