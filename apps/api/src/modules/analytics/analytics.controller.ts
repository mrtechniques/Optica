import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { PrismaService } from '../../database/prisma.service';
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
import { EmployeePerformanceService } from './employee-performance.service';
import { ExecutiveDashboardService } from './executive-dashboard.service';
import { FinancialAnalyticsService } from './financial-analytics.service';
import { InventoryAnalyticsService } from './inventory-analytics.service';
import { OperationalLoyaltyAnalyticsService } from './operational-loyalty-analytics.service';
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
    private readonly prisma: PrismaService,
    private readonly cache: AnalyticsCacheService,
    private readonly executiveService: ExecutiveDashboardService,
    private readonly salesService: SalesAnalyticsService,
    private readonly employeePerformanceService: EmployeePerformanceService,
    private readonly inventoryService: InventoryAnalyticsService,
    private readonly procurementService: ProcurementAnalyticsService,
    private readonly clinicService: ClinicAnalyticsService,
    private readonly spectacleService: SpectacleAnalyticsService,
    private readonly customerService: CustomerAnalyticsService,
    private readonly financialService: FinancialAnalyticsService,
    private readonly branchStaffService: BranchStaffAnalyticsService,
    private readonly operationalLoyaltyService: OperationalLoyaltyAnalyticsService,
    private readonly reportBuilderService: ReportBuilderService,
  ) {}

  private async resolveOrgDateRange(
    organizationId: string,
    query: AnalyticsQueryDto,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { timezone: true, financialYearStartMonth: true },
    });
    return resolveDateRange({
      preset: query.preset,
      fromDate: query.fromDate,
      toDate: query.toDate,
      timezone: org?.timezone ?? 'Asia/Kolkata',
      financialYearStartMonth: org?.financialYearStartMonth ?? 4,
    });
  }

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
  async getExecutive(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getSales(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.salesService.getSalesAnalytics(
      ctx.organizationId,
      branchIds,
      range,
      query,
    );
  }

  @Get('inventory')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_INVENTORY)
  @ApiOperation({
    summary: 'Get inventory valuation, ageing, movement & expiry analytics',
  })
  async getInventory(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.inventoryService.getInventoryAnalytics(
      ctx.organizationId,
      branchIds,
      range,
      query,
    );
  }

  @Get('procurement')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_PROCUREMENT)
  @ApiOperation({ summary: 'Get procurement, PO, GRN & supplier analytics' })
  async getProcurement(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getClinic(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getSpectacleOrders(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getCustomers(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getFinance(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getBranches(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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
  async getStaff(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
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

  @Get('staff/performance')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF)
  @ApiOperation({
    summary:
      'Get detailed employee sales & collections performance report with returns & contribution %',
  })
  async getEmployeePerformance(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    const includePerformance = this.hasPermission(
      ctx,
      OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF_PERFORMANCE,
    );
    return this.employeePerformanceService.getEmployeePerformanceReport(
      ctx.organizationId,
      branchIds,
      range,
      query,
      includePerformance,
    );
  }

  @Get('staff/:employeeId/transactions')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF)
  @ApiOperation({
    summary: 'Drill down into attributed sales transactions for an employee',
  })
  async getEmployeeTransactions(
    @TenantContext() ctx: FullTenantContext,
    @Param('employeeId') employeeId: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    const includePerformance = this.hasPermission(
      ctx,
      OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF_PERFORMANCE,
    );
    return this.employeePerformanceService.getEmployeeTransactions(
      ctx.organizationId,
      branchIds,
      employeeId,
      range,
      query,
      includePerformance,
    );
  }

  @Get('loyalty')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_CUSTOMERS)
  @ApiOperation({ summary: 'Get ledger-backed loyalty program analytics' })
  async getLoyalty(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.operationalLoyaltyService.getLoyaltyAnalytics(
      ctx.organizationId,
      branchIds,
      range,
    );
  }

  @Get('operational')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD)
  @ApiOperation({
    summary:
      'Get operational analytics (notifications, data import/export jobs & document storage)',
  })
  async getOperational(
    @TenantContext() ctx: FullTenantContext,
    @Query() query: AnalyticsQueryDto,
  ) {
    const range = await this.resolveOrgDateRange(ctx.organizationId, query);
    const { branchIds } = resolveAuthorizedBranchIds(ctx, query.branchId);
    return this.operationalLoyaltyService.getOperationalAnalytics(
      ctx.organizationId,
      branchIds,
      range,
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

  private assertCategoryPermission(ctx: FullTenantContext, category: string) {
    const categoryPermMap: Record<string, string> = {
      SALES: OPTICA_PERMISSIONS.ANALYTICS_VIEW_SALES,
      EMPLOYEE_PERFORMANCE: OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF,
      INVENTORY: OPTICA_PERMISSIONS.ANALYTICS_VIEW_INVENTORY,
      PROCUREMENT: OPTICA_PERMISSIONS.ANALYTICS_VIEW_PROCUREMENT,
      CLINIC: OPTICA_PERMISSIONS.ANALYTICS_VIEW_CLINIC,
      SPECTACLE_ORDERS: OPTICA_PERMISSIONS.ANALYTICS_VIEW_SPECTACLE_ORDERS,
      CUSTOMERS: OPTICA_PERMISSIONS.ANALYTICS_VIEW_CUSTOMERS,
      LOYALTY: OPTICA_PERMISSIONS.ANALYTICS_VIEW_CUSTOMERS,
      FINANCE: OPTICA_PERMISSIONS.ANALYTICS_VIEW_FINANCE,
      BRANCHES: OPTICA_PERMISSIONS.ANALYTICS_VIEW_BRANCHES,
      STAFF: OPTICA_PERMISSIONS.ANALYTICS_VIEW_STAFF,
      OPERATIONAL: OPTICA_PERMISSIONS.ANALYTICS_VIEW_DASHBOARD,
    };
    const required = categoryPermMap[category];
    if (required && !this.hasPermission(ctx, required)) {
      throw new ForbiddenException(
        `Missing required permission (${required}) to export ${category} reports.`,
      );
    }
  }

  @Post('exports')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_EXPORT_REPORTS)
  @ApiOperation({ summary: 'Generate a CSV, XLSX, PDF or JSON report export' })
  createExportJob(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateExportJobDto,
  ) {
    this.assertCategoryPermission(ctx, dto.category);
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

  @Get('exports/:exportId/download')
  @RequirePermissions(OPTICA_PERMISSIONS.ANALYTICS_EXPORT_REPORTS)
  @ApiOperation({
    summary: 'Download binary/text generated report export file',
  })
  async downloadExportJob(
    @TenantContext() ctx: FullTenantContext,
    @Param('exportId', ParseUUIDPipe) exportId: string,
    @Res() res: Response,
  ) {
    const { buffer, fileName, mimeType } =
      await this.reportBuilderService.getExportDownloadBuffer(
        ctx.organizationId,
        ctx.userId,
        exportId,
      );
    res.setHeader('Content-Type', mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${fileName.replace(/"/g, '')}"`,
    );
    res.send(buffer);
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
