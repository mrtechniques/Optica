import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { AnalyticsDatePreset, ReportCategory } from '@optica/validators';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../core/audit/audit.service';
import { PrismaService } from '../../database/prisma.service';
import { NotificationDispatcherService } from '../notifications/notification-dispatcher.service';
import { resolveDateRange } from './analytics-helpers';
import { BranchStaffAnalyticsService } from './branch-staff-analytics.service';
import { ClinicAnalyticsService } from './clinic-analytics.service';
import { CustomerAnalyticsService } from './customer-analytics.service';
import {
  CreateExportJobDto,
  CreateSavedReportDto,
  CreateScheduledReportDto,
  UpdateScheduledReportDto,
} from './dto/analytics.dto';
import { FinancialAnalyticsService } from './financial-analytics.service';
import { InventoryAnalyticsService } from './inventory-analytics.service';
import { ProcurementAnalyticsService } from './procurement-analytics.service';
import { SalesAnalyticsService } from './sales-analytics.service';
import { SpectacleAnalyticsService } from './spectacle-analytics.service';

const ALLOWED_COLUMNS_BY_CATEGORY: Record<ReportCategory, readonly string[]> = {
  SALES: ['date', 'salesCount', 'amount', 'branchName', 'totalAmount'],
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
};

function stringifyCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (
    typeof val === 'string' ||
    typeof val === 'number' ||
    typeof val === 'boolean'
  ) {
    return String(val);
  }
  return JSON.stringify(val);
}

function escapeCsvCell(val: unknown): string {
  const str = stringifyCell(val);
  const formulaSafe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

@Injectable()
export class ReportBuilderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
    private readonly salesAnalytics: SalesAnalyticsService,
    private readonly inventoryAnalytics: InventoryAnalyticsService,
    private readonly procurementAnalytics: ProcurementAnalyticsService,
    private readonly clinicAnalytics: ClinicAnalyticsService,
    private readonly spectacleAnalytics: SpectacleAnalyticsService,
    private readonly customerAnalytics: CustomerAnalyticsService,
    private readonly financialAnalytics: FinancialAnalyticsService,
    private readonly branchStaffAnalytics: BranchStaffAnalyticsService,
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
    const range = resolveDateRange({
      preset:
        (filters.preset as AnalyticsDatePreset | undefined) ?? 'LAST_30_DAYS',
      fromDate:
        typeof filters.fromDate === 'string' ? filters.fromDate : undefined,
      toDate: typeof filters.toDate === 'string' ? filters.toDate : undefined,
    });

    switch (category) {
      case 'SALES': {
        const res = await this.salesAnalytics.getSalesAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return res.dailyTrend.map((d) => ({
          date: d.date,
          salesCount: d.salesCount,
          amount: d.amount,
        }));
      }
      case 'INVENTORY': {
        const res = await this.inventoryAnalytics.getInventoryAnalytics(
          organizationId,
          branchIds,
          range,
        );
        return res.byBranch.map((b) => ({
          branchName: b.branchName,
          units: b.units,
          valuation: b.valuation,
        }));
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
    }
  }

  async createSavedReport(
    organizationId: string,
    actorUserId: string,
    dto: CreateSavedReportDto,
  ) {
    this.validateColumns(dto.category, dto.configuration.columns);

    const report = await this.prisma.savedReport.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        name: dto.name.trim(),
        description: dto.description?.trim() ?? null,
        category: dto.category,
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

    let content = '';
    let mimeType = 'text/csv; charset=utf-8';
    let ext = 'csv';

    if (dto.format === 'CSV') {
      const lines = [
        `# ${dto.title}`,
        headers.map(escapeCsvCell).join(','),
        ...safeRows.map((r) =>
          headers.map((h) => escapeCsvCell(r[h])).join(','),
        ),
      ];
      content = lines.join('\n');
    } else if (dto.format === 'XLSX') {
      mimeType =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      ext = 'xlsx';
      const lines = [
        headers.join('\t'),
        ...safeRows.map((r) =>
          headers.map((h) => stringifyCell(r[h])).join('\t'),
        ),
      ];
      content = lines.join('\n');
    } else {
      mimeType = 'application/pdf';
      ext = 'pdf';
      const textBody = safeRows
        .slice(0, 50)
        .map((r) =>
          headers.map((h) => `${h}: ${stringifyCell(r[h])}`).join(' | '),
        )
        .join('\n');
      content = `%PDF-1.4\n% OPTICA Analytics Report: ${dto.title}\n${textBody}\n%%EOF`;
    }

    const fileName = `${dto.category.toLowerCase()}-${Date.now()}.${ext}`;
    const job = await this.prisma.reportExportJob.create({
      data: {
        organizationId,
        category: dto.category,
        format: dto.format,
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
      completedAt: job.completedAt,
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
    return job;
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
    const scheduled = await this.prisma.scheduledReport.create({
      data: {
        organizationId,
        branchId: dto.branchId ?? null,
        savedReportId: dto.savedReportId ?? null,
        name: dto.name.trim(),
        category: dto.category,
        format: dto.format ?? 'CSV',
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
