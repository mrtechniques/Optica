import {
  BadRequestException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AnalyticsDatePreset, ReportCategory } from '@optica/validators';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import {
  generateCsvBuffer,
  generateJsonBuffer,
  generatePdfBuffer,
  generateXlsxBuffer,
  type ExportColumn,
} from '../data-management/formatters/export-formatter.util';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { resolveDateRange } from './analytics-helpers';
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
import { FinancialAnalyticsService } from './financial-analytics.service';
import { InventoryAnalyticsService } from './inventory-analytics.service';
import { OperationalLoyaltyAnalyticsService } from './operational-loyalty-analytics.service';
import { ProcurementAnalyticsService } from './procurement-analytics.service';
import { SalesAnalyticsService } from './sales-analytics.service';
import { SpectacleAnalyticsService } from './spectacle-analytics.service';

const ALLOWED_COLUMNS_BY_CATEGORY: Record<ReportCategory, readonly string[]> = {
  SALES: ['date', 'salesCount', 'amount', 'branchName', 'totalAmount'],
  EMPLOYEE_PERFORMANCE: [
    'employeeName',
    'salesCount',
    'grossSales',
    'returnsAmount',
    'netSales',
    'collectionsTotal',
    'cashCollected',
    'upiCollected',
    'cardCollected',
    'creditBalanceDue',
    'averageBillValue',
    'contributionPct',
  ],
  INVENTORY: [
    'sku',
    'productName',
    'branchName',
    'availableQuantity',
    'reorderLevel',
    'valuation',
  ],
  PROCUREMENT: ['supplierName', 'invoiceCount', 'totalAmount', 'status'],
  CLINIC: ['date', 'appointments', 'branchName', 'count'],
  SPECTACLE_ORDERS: [
    'labName',
    'ordersCount',
    'rejectedItems',
    'avgTurnaroundDays',
  ],
  CUSTOMERS: ['metric', 'value'],
  LOYALTY: ['entryType', 'count', 'pointsDelta'],
  FINANCE: ['metric', 'value'],
  BRANCHES: [
    'code',
    'name',
    'salesCount',
    'salesAmount',
    'inventoryValuation',
    'appointmentsCount',
    'spectacleOrdersCount',
  ],
  STAFF: [
    'staffName',
    'salesTransactionsCount',
    'appointmentsHandled',
    'salesTotal',
  ],
  OPERATIONAL: ['section', 'metric', 'value'],
};

@Injectable()
export class ReportBuilderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly salesAnalytics: SalesAnalyticsService,
    private readonly employeePerformance: EmployeePerformanceService,
    private readonly inventoryAnalytics: InventoryAnalyticsService,
    private readonly procurementAnalytics: ProcurementAnalyticsService,
    private readonly clinicAnalytics: ClinicAnalyticsService,
    private readonly spectacleAnalytics: SpectacleAnalyticsService,
    private readonly customerAnalytics: CustomerAnalyticsService,
    private readonly financialAnalytics: FinancialAnalyticsService,
    private readonly branchStaffAnalytics: BranchStaffAnalyticsService,
    private readonly operationalLoyaltyAnalytics: OperationalLoyaltyAnalyticsService,
    private readonly notificationDispatcher: NotificationDispatcherService,
  ) {}

  getControlledSchema() {
    return ALLOWED_COLUMNS_BY_CATEGORY;
  }

  private validateColumns(category: ReportCategory, columns?: string[]) {
    if (!columns || columns.length === 0) return;
    const allowed = new Set(ALLOWED_COLUMNS_BY_CATEGORY[category]);
    for (const col of columns) {
      if (!allowed.has(col)) {
        throw new BadRequestException(
          `Column "${col}" is not permitted for report category ${category}.`,
        );
      }
    }
  }

  private async computeDataset(
    organizationId: string,
    branchIds: string[] | null,
    singleBranchId: string | undefined,
    category: ReportCategory,
    filters: Record<string, unknown>,
    includeSensitiveFinance: boolean,
    includeStaffPerformance: boolean,
  ): Promise<Array<Record<string, unknown>>> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { timezone: true, financialYearStartMonth: true },
    });
    const range = resolveDateRange({
      preset:
        (filters.preset as AnalyticsDatePreset | undefined) ?? 'LAST_30_DAYS',
      fromDate:
        typeof filters.fromDate === 'string' ? filters.fromDate : undefined,
      toDate: typeof filters.toDate === 'string' ? filters.toDate : undefined,
      timezone: org?.timezone ?? 'Asia/Kolkata',
      financialYearStartMonth: org?.financialYearStartMonth ?? 4,
    });

    const queryFilters: AnalyticsQueryDto = {
      preset: range.preset,
      fromDate:
        typeof filters.fromDate === 'string' ? filters.fromDate : undefined,
      toDate: typeof filters.toDate === 'string' ? filters.toDate : undefined,
      employeeId:
        typeof filters.employeeId === 'string' ? filters.employeeId : undefined,
      customerId:
        typeof filters.customerId === 'string' ? filters.customerId : undefined,
      supplierId:
        typeof filters.supplierId === 'string' ? filters.supplierId : undefined,
      productId:
        typeof filters.productId === 'string' ? filters.productId : undefined,
      categoryId:
        typeof filters.categoryId === 'string' ? filters.categoryId : undefined,
      paymentMethod:
        typeof filters.paymentMethod === 'string'
          ? filters.paymentMethod
          : undefined,
      transactionStatus:
        typeof filters.transactionStatus === 'string'
          ? filters.transactionStatus
          : undefined,
      groupBy:
        filters.groupBy === 'day' ||
        filters.groupBy === 'week' ||
        filters.groupBy === 'month'
          ? filters.groupBy
          : undefined,
      search: typeof filters.search === 'string' ? filters.search : undefined,
      sortBy: typeof filters.sortBy === 'string' ? filters.sortBy : undefined,
      sortOrder:
        filters.sortOrder === 'asc' || filters.sortOrder === 'desc'
          ? filters.sortOrder
          : undefined,
      page: 1,
      limit: 200,
    };

    switch (category) {
      case 'SALES': {
        const res = await this.salesAnalytics.getSalesAnalytics(
          organizationId,
          branchIds,
          range,
          queryFilters,
        );
        return res.dailyTrend.map((d) => ({
          date: d.date,
          salesCount: d.salesCount,
          amount: d.amount,
        }));
      }
      case 'EMPLOYEE_PERFORMANCE': {
        const res = await this.employeePerformance.getEmployeePerformanceReport(
          organizationId,
          branchIds,
          range,
          queryFilters,
          includeStaffPerformance,
        );
        return res.items;
      }
      case 'INVENTORY': {
        const res = await this.inventoryAnalytics.getInventoryAnalytics(
          organizationId,
          branchIds,
          range,
          queryFilters,
        );
        return res.stockItemsPaginated.items;
      }
      case 'PROCUREMENT': {
        const res = await this.procurementAnalytics.getProcurementAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return res.topSuppliers.map((s) => ({
          supplierName: s.supplierName,
          invoiceCount: s.invoiceCount,
          totalAmount: s.totalAmount,
        }));
      }
      case 'CLINIC': {
        const res = await this.clinicAnalytics.getClinicAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return res.dailyTrend.map((d) => ({
          date: d.date,
          appointments: d.appointments,
        }));
      }
      case 'SPECTACLE_ORDERS': {
        const res = await this.spectacleAnalytics.getSpectacleAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return res.byLaboratory.map((l) => ({
          labName: l.labName,
          ordersCount: l.ordersCount,
          rejectedItems: l.rejectedItems,
          avgTurnaroundDays: l.avgTurnaroundDays,
        }));
      }
      case 'CUSTOMERS': {
        const res = await this.customerAnalytics.getCustomerAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return Object.entries(res.summary).map(([metric, value]) => ({
          metric,
          value,
        }));
      }
      case 'FINANCE': {
        const res = await this.financialAnalytics.getFinancialAnalytics(
          organizationId,
          singleBranchId,
          range,
          includeSensitiveFinance,
        );
        return Object.entries(res.summary).map(([metric, value]) => ({
          metric,
          value,
        }));
      }
      case 'BRANCHES': {
        const res = await this.branchStaffAnalytics.getBranchComparison(
          organizationId,
          branchIds,
          range,
        );
        return res.branches;
      }
      case 'STAFF': {
        const res = await this.branchStaffAnalytics.getStaffAnalytics(
          organizationId,
          branchIds,
          range,
          includeStaffPerformance,
        );
        return res.staff;
      }
      case 'LOYALTY': {
        const res = await this.operationalLoyaltyAnalytics.getLoyaltyAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return res.periodMovements.map((m) => ({
          entryType: m.entryType,
          count: m.count,
          pointsDelta: m.pointsDelta,
        }));
      }
      case 'OPERATIONAL': {
        const res =
          await this.operationalLoyaltyAnalytics.getOperationalAnalytics(
            organizationId,
            branchIds,
            range,
          );
        return [
          ...Object.entries(res.notifications.byStatus).map(([k, v]) => ({
            section: 'NOTIFICATIONS',
            metric: k,
            value: v,
          })),
          {
            section: 'STORAGE',
            metric: 'usedBytes',
            value: res.documentStorage.usedBytes,
          },
          {
            section: 'STORAGE',
            metric: 'fileCount',
            value: res.documentStorage.fileCount,
          },
        ];
      }
    }
  }

  async createSavedReport(
    organizationId: string,
    actorUserId: string,
    dto: CreateSavedReportDto,
  ) {
    this.validateColumns(dto.category, dto.configuration.columns);

    const dbCategoryMap: Record<string, string> = {
      EMPLOYEE_PERFORMANCE: 'STAFF',
      LOYALTY: 'CUSTOMERS',
      OPERATIONAL: 'BRANCHES',
    };
    const dbCategory = (dbCategoryMap[dto.category] ?? dto.category) as never;

    const report = await this.prisma.savedReport.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        category: dbCategory,
        configuration: dto.configuration,
        isShared: dto.isShared ?? false,
        createdById: actorUserId,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'analytics.saved_report.created',
      entityType: 'SavedReport',
      entityId: report.id,
      metadata: { name: report.name, category: report.category },
    });

    return report;
  }

  async listSavedReports(organizationId: string, userId: string) {
    return this.prisma.savedReport.findMany({
      where: {
        organizationId,
        OR: [{ isShared: true }, { createdById: userId }],
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async getSavedReport(
    organizationId: string,
    userId: string,
    reportId: string,
  ) {
    const report = await this.prisma.savedReport.findFirst({
      where: {
        id: reportId,
        organizationId,
        OR: [{ isShared: true }, { createdById: userId }],
      },
      include: {
        executions: { orderBy: { executedAt: 'desc' }, take: 10 },
      },
    });
    if (!report) {
      throw new NotFoundException('Saved report not found.');
    }
    return report;
  }

  async executeSavedReport(
    organizationId: string,
    userId: string,
    reportId: string,
    branchIds: string[] | null,
    singleBranchId: string | undefined,
    includeSensitiveFinance: boolean,
    includeStaffPerformance: boolean,
  ) {
    const report = await this.getSavedReport(organizationId, userId, reportId);
    const start = Date.now();
    const config = (report.configuration ?? {}) as Record<string, unknown>;

    const rows = await this.computeDataset(
      organizationId,
      branchIds,
      singleBranchId,
      report.category,
      config,
      includeSensitiveFinance,
      includeStaffPerformance,
    );

    const selectedCols = Array.isArray(config.columns)
      ? (config.columns as string[])
      : null;
    const filteredRows =
      selectedCols && selectedCols.length > 0
        ? rows.map((row) => {
            const obj: Record<string, unknown> = {};
            for (const c of selectedCols) {
              if (c in row) obj[c] = row[c];
            }
            return obj;
          })
        : rows;

    const execution = await this.prisma.savedReportExecution.create({
      data: {
        organizationId,
        savedReportId: report.id,
        executedById: userId,
        rowCount: filteredRows.length,
        durationMs: Date.now() - start,
        filters: config as Prisma.InputJsonValue,
      },
    });

    return {
      report,
      executionId: execution.id,
      rowCount: filteredRows.length,
      rows: filteredRows,
    };
  }

  async createExportJob(
    organizationId: string,
    actorUserId: string,
    branchIds: string[] | null,
    singleBranchId: string | undefined,
    dto: CreateExportJobDto,
    includeSensitiveFinance: boolean,
    includeStaffPerformance: boolean,
  ) {
    const filters = dto.filters ?? {};
    const rows = await this.computeDataset(
      organizationId,
      branchIds,
      singleBranchId,
      dto.category,
      filters,
      includeSensitiveFinance,
      includeStaffPerformance,
    );

    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['message'];
    const safeRows = rows.length > 0 ? rows : [{ message: 'No records found' }];
    const columns: ExportColumn[] = headers.map((h) => ({
      key: h,
      label: h,
    }));

    let content = '';
    let mimeType = 'text/csv; charset=utf-8';
    let ext = 'csv';
    let encoding: 'utf8' | 'base64' = 'utf8';

    if (dto.format === 'CSV') {
      const buf = generateCsvBuffer(columns, safeRows);
      content = buf.toString('utf8');
    } else if (dto.format === 'JSON') {
      mimeType = 'application/json; charset=utf-8';
      ext = 'json';
      const buf = generateJsonBuffer(
        {
          title: dto.title.trim(),
          category: dto.category,
          filters,
        },
        safeRows,
      );
      content = buf.toString('utf8');
    } else if (dto.format === 'XLSX') {
      mimeType =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      ext = 'xlsx';
      encoding = 'base64';
      const buf = await generateXlsxBuffer(dto.title.trim(), columns, safeRows);
      content = buf.toString('base64');
    } else {
      mimeType = 'application/pdf';
      ext = 'pdf';
      encoding = 'base64';
      const filterSubtitle = `Category: ${dto.category} | Filters: ${JSON.stringify(filters)}`;
      const buf = await generatePdfBuffer(
        dto.title.trim(),
        filterSubtitle.slice(0, 120),
        columns,
        safeRows,
      );
      content = buf.toString('base64');
    }

    const dbCategoryMap: Record<string, string> = {
      EMPLOYEE_PERFORMANCE: 'STAFF',
      LOYALTY: 'CUSTOMERS',
      OPERATIONAL: 'BRANCHES',
    };
    const dbCategory = (dbCategoryMap[dto.category] ?? dto.category) as never;
    const dbFormat = (dto.format === 'JSON' ? 'CSV' : dto.format) as never;

    const fileName = `${dto.category.toLowerCase()}-${Date.now()}.${ext}`;
    const job = await this.prisma.reportExportJob.create({
      data: {
        organizationId,
        category: dbCategory,
        format: dbFormat,
        title: dto.title.trim(),
        filters: filters as Prisma.InputJsonValue,
        status: 'COMPLETED',
        rowCount: rows.length,
        fileName,
        mimeType,
        content,
        createdById: actorUserId,
        completedAt: new Date(),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'analytics.export.created',
      entityType: 'ReportExportJob',
      entityId: job.id,
      metadata: {
        category: job.category,
        format: job.format,
        rowCount: job.rowCount,
      },
    });

    return {
      id: job.id,
      category: job.category,
      format: job.format,
      title: job.title,
      status: job.status,
      rowCount: job.rowCount,
      fileName: job.fileName,
      mimeType: job.mimeType,
      encoding,
      completedAt: job.completedAt,
      expiresAt: job.completedAt
        ? new Date(job.completedAt.getTime() + 24 * 60 * 60 * 1000)
        : null,
    };
  }

  async getExportJob(
    organizationId: string,
    actorUserId: string,
    exportId: string,
  ) {
    const job = await this.prisma.reportExportJob.findFirst({
      where: { id: exportId, organizationId, createdById: actorUserId },
    });
    if (!job) {
      throw new NotFoundException('Export job not found.');
    }
    const expiresAt = job.completedAt
      ? new Date(job.completedAt.getTime() + 24 * 60 * 60 * 1000)
      : null;
    if (expiresAt && Date.now() > expiresAt.getTime()) {
      throw new GoneException(
        'Report export has expired. Please generate a new export.',
      );
    }
    const encoding =
      job.format === 'XLSX' || job.format === 'PDF' ? 'base64' : 'utf8';
    return { ...job, encoding, expiresAt };
  }

  async getExportDownloadBuffer(
    organizationId: string,
    actorUserId: string,
    exportId: string,
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string }> {
    const job = await this.getExportJob(organizationId, actorUserId, exportId);
    const raw = job.content ?? '';
    const buffer =
      job.encoding === 'base64'
        ? Buffer.from(raw, 'base64')
        : Buffer.from(raw, 'utf8');
    return {
      buffer,
      fileName: job.fileName ?? `${job.category.toLowerCase()}.bin`,
      mimeType: job.mimeType ?? 'application/octet-stream',
    };
  }

  private computeNextRun(frequency: 'DAILY' | 'WEEKLY' | 'MONTHLY'): Date {
    const now = Date.now();
    if (frequency === 'DAILY') return new Date(now + 86_400_000);
    if (frequency === 'WEEKLY') return new Date(now + 7 * 86_400_000);
    return new Date(now + 30 * 86_400_000);
  }

  async createScheduledReport(
    organizationId: string,
    actorUserId: string,
    dto: CreateScheduledReportDto,
  ) {
    const dbCategoryMap: Record<string, string> = {
      EMPLOYEE_PERFORMANCE: 'STAFF',
      LOYALTY: 'CUSTOMERS',
      OPERATIONAL: 'BRANCHES',
    };
    const dbCategory = (dbCategoryMap[dto.category] ?? dto.category) as never;
    const dbFormat = (
      dto.format === 'JSON' ? 'CSV' : (dto.format ?? 'CSV')
    ) as never;

    const scheduled = await this.prisma.scheduledReport.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        savedReportId: dto.savedReportId ?? null,
        name: dto.name.trim(),
        category: dbCategory,
        format: dbFormat,
        frequency: dto.frequency,
        deliveryChannel: dto.deliveryChannel ?? 'EMAIL',
        recipientEmails: dto.recipientEmails ?? [],
        recipientUserIds: [actorUserId] as Prisma.InputJsonValue,
        filters: (dto.filters ?? {}) as Prisma.InputJsonValue,
        nextRunAt: this.computeNextRun(dto.frequency),
        createdById: actorUserId,
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'analytics.scheduled_report.created',
      entityType: 'ScheduledReport',
      entityId: scheduled.id,
      metadata: { name: scheduled.name, frequency: scheduled.frequency },
    });

    return scheduled;
  }

  async listScheduledReports(organizationId: string) {
    return this.prisma.scheduledReport.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async updateScheduledReport(
    organizationId: string,
    actorUserId: string,
    scheduleId: string,
    dto: UpdateScheduledReportDto,
  ) {
    const existing = await this.prisma.scheduledReport.findFirst({
      where: { id: scheduleId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Scheduled report not found.');
    }

    const updated = await this.prisma.scheduledReport.update({
      where: { id: existing.id },
      data: {
        ...(dto.isPaused !== undefined ? { isPaused: dto.isPaused } : {}),
        ...(dto.frequency ? { frequency: dto.frequency } : {}),
      },
    });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'analytics.scheduled_report.updated',
      entityType: 'ScheduledReport',
      entityId: updated.id,
      metadata: { isPaused: updated.isPaused, frequency: updated.frequency },
    });

    return updated;
  }

  async deleteScheduledReport(
    organizationId: string,
    actorUserId: string,
    scheduleId: string,
  ) {
    const existing = await this.prisma.scheduledReport.findFirst({
      where: { id: scheduleId, organizationId },
    });
    if (!existing) {
      throw new NotFoundException('Scheduled report not found.');
    }

    await this.prisma.scheduledReport.delete({ where: { id: existing.id } });

    await this.auditService.log({
      organizationId,
      actorUserId,
      action: 'analytics.scheduled_report.deleted',
      entityType: 'ScheduledReport',
      entityId: existing.id,
      metadata: { name: existing.name },
    });

    return { deleted: true, id: existing.id };
  }

  async executeScheduledReportNow(
    organizationId: string,
    actorUserId: string,
    scheduleId: string,
    branchIds: string[] | null,
    singleBranchId: string | undefined,
    includeSensitiveFinance: boolean,
    includeStaffPerformance: boolean,
  ) {
    const schedule = await this.prisma.scheduledReport.findFirst({
      where: { id: scheduleId, organizationId },
    });
    if (!schedule) {
      throw new NotFoundException('Scheduled report not found.');
    }

    const job = await this.createExportJob(
      organizationId,
      actorUserId,
      branchIds,
      singleBranchId,
      {
        category: schedule.category,
        format: schedule.format,
        title: schedule.name,
        filters: (schedule.filters ?? {}) as Record<string, unknown>,
      },
      includeSensitiveFinance,
      includeStaffPerformance,
    );

    const emails = Array.isArray(schedule.recipientEmails)
      ? (schedule.recipientEmails as string[])
      : [];

    if (schedule.deliveryChannel === 'EMAIL' && emails.length > 0) {
      for (const email of emails) {
        await this.notificationDispatcher.sendNotification(
          organizationId,
          actorUserId,
          {
            recipientType: 'EXTERNAL',
            recipientContact: email,
            channel: 'EMAIL',
            category: 'SYSTEM',
            eventKey: 'analytics.scheduled_report_ready',
            subject: `Scheduled Report: ${schedule.name}`,
            body: `<p>Your scheduled ${schedule.category} report (${job.rowCount} rows) has been generated.</p>`,
            sourceModule: 'ANALYTICS',
            sourceEntityType: 'ScheduledReport',
            sourceEntityId: schedule.id,
          },
        );
      }
    } else {
      await this.notificationDispatcher.sendNotification(
        organizationId,
        actorUserId,
        {
          recipientType: 'USER',
          recipientId: actorUserId,
          channel: 'IN_APP',
          category: 'SYSTEM',
          eventKey: 'analytics.scheduled_report_ready',
          subject: `Scheduled Report Ready: ${schedule.name}`,
          body: `Your ${schedule.category} report (${job.rowCount} rows) is ready.`,
          deepLink: '/organization/analytics/scheduled-reports',
          sourceModule: 'ANALYTICS',
          sourceEntityType: 'ScheduledReport',
          sourceEntityId: schedule.id,
        },
      );
    }

    await this.prisma.scheduledReport.update({
      where: { id: schedule.id },
      data: {
        lastRunAt: new Date(),
        lastRunStatus: 'COMPLETED',
        nextRunAt: this.computeNextRun(schedule.frequency),
      },
    });

    return {
      scheduleId: schedule.id,
      exportJobId: job.id,
      rowCount: job.rowCount,
    };
  }
}
