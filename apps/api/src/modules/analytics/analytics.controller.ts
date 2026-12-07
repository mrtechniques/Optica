import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { AnalyticsCacheService } from './analytics-cache.service';
import {
  resolveAuthorizedBranchIds,
  resolveDateRange,
} from './analytics-helpers';
import { BranchStaffAnalyticsService } from './branch-staff-analytics.service';
import { ClinicAnalyticsService } from './clinic-analytics.service';
import { CustomerAnalyticsService } from './customer-analytics.service';
import {
  AnalyticsQueryDto,
  CreateExportJobDto,
  CreateSavedReportDto,
  CreateScheduledReportDto,
  UpdateScheduledReportDto,
} from './dto/analytics.dto';
import { ExecutiveDashboardService } from './executive-dashboard.service';
import { FinancialAnalyticsService } from './financial-analytics.service';
import { InventoryAnalyticsService } from './inventory-analytics.service';
import { ProcurementAnalyticsService } from './procurement-analytics.service';
import { ReportBuilderService } from './report-builder.service';
import { SalesAnalyticsService } from './sales-analytics.service';
import { SpectacleAnalyticsService } from './spectacle-analytics.service';

@ApiTags('Reports & Analytics')
@ApiBearerAuth()
@RequireModule(OPTICA_MODULE_KEYS.REPORTS)
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly cache: AnalyticsCacheService,
    private readonly executiveService: ExecutiveDashboardService,
    private readonly salesService: SalesAnalyticsService,
    private readonly inventoryService: InventoryAnalyticsService,
    private readonly procurementService: ProcurementAnalyticsService,
    private readonly clinicService: ClinicAnalyticsService,
    private readonly spectacleService: SpectacleAnalyticsService,
    private readonly customerService: CustomerAnalyticsService,
    private readonly financialService: FinancialAnalyticsService,
    private readonly branchStaffService: BranchStaffAnalyticsService,
    private readonly reportBuilderService: ReportBuilderService,
  ) {}

  private hasPermission(ctx: FullTenantContext, perm: string): boolean {
    return ctx.isOwner || ctx.isSuperAdmin || ctx.permissions.includes(perm);
  }

  @Get('overview')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get analytics overview dashboard' })
  getOverview(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.getExecutive(ctx, query);
  }

  @Get('pilot-operations')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get live pilot operational monitoring metrics' })
  getPilotOperations(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    const { branchIds } = resolveAuthorizedBranchIds(ctx, branchId);
    return this.executiveService.getPilotOperations(
      ctx.organizationId,
      branchIds,
    );
  }

  @Get('executive')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get executive KPIs, trends & recent activity' })
  getExecutive(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds, singleBranchId } = resolveAuthorizedBranchIds(
      ctx,
      query.branchId,
    );
    const includeSensitive = this.hasPermission(
      ctx,
      OPTICA_PERMISSIONS.ANALYTICS_VIEW_SENSITIVE_FINANCIAL_METRICS,
    );
    const cacheKey = this.cache.buildKey({
      organizationId: ctx.organizationId,
      reportKey: 'executive',
      branchScope: branchIds ? branchIds.join(',') : 'ALL',
      fromIso: range.fromIso,
      toIso: range.toIso,
      scopeFlag: includeSensitive ? 'sens' : 'std',
    });

    return this.cache.getOrCompute(cacheKey, () =>
      this.executiveService.getExecutiveDashboard(
        ctx.organizationId,
        branchIds,
        singleBranchId,
        range,
        includeSensitive,
      ),
    );
  }

  @Get('sales')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_SALES)
  @ApiOperation({
    summary: 'Get sales analytics, trends, payment & product breakdowns',
  })
  getSales(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.salesService.getSalesAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('inventory')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_INVENTORY)
  @ApiOperation({
    summary: 'Get inventory valuation, ageing, movement & expiry analytics',
  })
  getInventory(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.inventoryService.getInventoryAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('procurement')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_PROCUREMENT)
  @ApiOperation({ summary: 'Get procurement, PO, GRN & supplier analytics' })
  getProcurement(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.procurementService.getProcurementAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('clinic')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_CLINIC)
  @ApiOperation({
    summary: 'Get aggregate clinic & appointment analytics (privacy-safe)',
  })
  getClinic(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.clinicService.getClinicAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('spectacle-orders')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_SPECTACLE_ORDERS)
  @ApiOperation({
    summary: 'Get spectacle order pipeline, lab turnaround & QC analytics',
  })
  getSpectacleOrders(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.spectacleService.getSpectacleAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('customers')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_CUSTOMERS)
  @ApiOperation({ summary: 'Get customer retention, CLV & consent analytics' })
  getCustomers(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.customerService.getCustomerAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('finance')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_FINANCE)
  @ApiOperation({
    summary: 'Get accounting-sourced financial analytics (Module 10 truth)',
  })
  getFinance(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { singleBranchId } = resolveAuthorizedBranchIds(ctx, query.branchId);
    const includeSensitive = this.hasPermission(
      ctx,
      OPTICA_PERMISSIONS.ANALYTICS_VIEW_SENSITIVE_FINANCIAL_METRICS,
    );
    return this.financialService.getFinancialAnalytics(
      ctx.organizationId,
      singleBranchId,
      range,
      includeSensitive,
    );
  }

  @Get('branches')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_BRANCHES)
  @ApiOperation({
    summary: 'Get multi-branch comparison & consolidated analytics',
  })
  getBranches(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.branchStaffService.getBranchComparison(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('staff')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF)
  @ApiOperation({ summary: 'Get recorded staff activity analytics' })
  getStaff(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = resolveDateRange(query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    const includePerformance = this.hasPermission(
      ctx,
      OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF_PERFORMANCE,
    );
    return this.branchStaffService.getStaffAnalytics(
      ctx.organizationId,
      branchIds,
      range,
      includePerformance,
    );
  }

  // ---------------------------------------------------------------------------
  // Custom Report Builder, Exports & Scheduled Reports
  // ---------------------------------------------------------------------------
  @Get('custom-reports/schema')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get controlled reporting schema columns' })
  getReportSchema() {
    return this.reportBuilderService.getControlledSchema();
  }

  @Post('custom-reports')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_CREATE_CUSTOM_REPORTS)
  @ApiOperation({ summary: 'Save a custom report configuration' })
  createSavedReport(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateSavedReportDto,
  ) {
    return this.reportBuilderService.createSavedReport(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('custom-reports')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'List saved reports' })
  listSavedReports(@TenantContext() ctx: FullTenantContext) {
    return this.reportBuilderService.listSavedReports(
      ctx.organizationId,
      ctx.userId,
    );
  }

  @Get('custom-reports/:reportId')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get saved report details' })
  getSavedReport(
    @TenantContext() ctx: FullTenantContext,
    @Param('reportId', ParseUUIDPipe) reportId: string,
  ) {
    return this.reportBuilderService.getSavedReport(
      ctx.organizationId,
      ctx.userId,
      reportId,
    );
  }

  @Post('custom-reports/:reportId/execute')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Execute a saved custom report' })
  executeSavedReport(
    @TenantContext() ctx: FullTenantContext,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Query('branchId') branchId?: string,
  ) {
    const { branchIds, singleBranchId } = resolveAuthorizedBranchIds(
      ctx,
      branchId,
    );
    return this.reportBuilderService.executeSavedReport(
      ctx.organizationId,
      ctx.userId,
      reportId,
      branchIds,
      singleBranchId,
      this.hasPermission(
        ctx,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_SENSITIVE_FINANCIAL_METRICS,
      ),
      this.hasPermission(
        ctx,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF_PERFORMANCE,
      ),
    );
  }

  @Post('exports')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_EXPORT_REPORTS)
  @ApiOperation({ summary: 'Generate a CSV, XLSX or PDF report export' })
  createExportJob(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateExportJobDto,
  ) {
    const reqBranch =
      typeof dto.filters?.branchId === 'string'
        ? dto.filters.branchId
        : undefined;
    const { branchIds, singleBranchId } = resolveAuthorizedBranchIds(
      ctx,
      reqBranch,
    );
    return this.reportBuilderService.createExportJob(
      ctx.organizationId,
      ctx.userId,
      branchIds,
      singleBranchId,
      dto,
      this.hasPermission(
        ctx,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_SENSITIVE_FINANCIAL_METRICS,
      ),
      this.hasPermission(
        ctx,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF_PERFORMANCE,
      ),
    );
  }

  @Get('exports/:exportId')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_EXPORT_REPORTS)
  @ApiOperation({ summary: 'Download/inspect generated report export' })
  getExportJob(
    @TenantContext() ctx: FullTenantContext,
    @Param('exportId', ParseUUIDPipe) exportId: string,
  ) {
    return this.reportBuilderService.getExportJob(
      ctx.organizationId,
      ctx.userId,
      exportId,
    );
  }

  @Post('scheduled-reports')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_SCHEDULE_REPORTS)
  @ApiOperation({ summary: 'Schedule a recurring analytics report' })
  createScheduledReport(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateScheduledReportDto,
  ) {
    return this.reportBuilderService.createScheduledReport(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('scheduled-reports')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'List scheduled reports' })
  listScheduledReports(@TenantContext() ctx: FullTenantContext) {
    return this.reportBuilderService.listScheduledReports(ctx.organizationId);
  }

  @Patch('scheduled-reports/:scheduleId')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_MANAGE_SCHEDULED_REPORTS)
  @ApiOperation({ summary: 'Pause, resume or update scheduled report' })
  updateScheduledReport(
    @TenantContext() ctx: FullTenantContext,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
    @Body() dto: UpdateScheduledReportDto,
  ) {
    return this.reportBuilderService.updateScheduledReport(
      ctx.organizationId,
      ctx.userId,
      scheduleId,
      dto,
    );
  }

  @Post('scheduled-reports/:scheduleId/run')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_MANAGE_SCHEDULED_REPORTS)
  @ApiOperation({
    summary: 'Execute a scheduled report immediately and notify via Module 11',
  })
  runScheduledReport(
    @TenantContext() ctx: FullTenantContext,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
  ) {
    const { branchIds, singleBranchId } = resolveAuthorizedBranchIds(ctx);
    return this.reportBuilderService.executeScheduledReportNow(
      ctx.organizationId,
      ctx.userId,
      scheduleId,
      branchIds,
      singleBranchId,
      this.hasPermission(
        ctx,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_SENSITIVE_FINANCIAL_METRICS,
      ),
      this.hasPermission(
        ctx,
        OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF_PERFORMANCE,
      ),
    );
  }

  @Delete('scheduled-reports/:scheduleId')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_MANAGE_SCHEDULED_REPORTS)
  @ApiOperation({ summary: 'Delete a scheduled report' })
  deleteScheduledReport(
    @TenantContext() ctx: FullTenantContext,
    @Param('scheduleId', ParseUUIDPipe) scheduleId: string,
  ) {
    return this.reportBuilderService.deleteScheduledReport(
      ctx.organizationId,
      ctx.userId,
      scheduleId,
    );
  }
}
