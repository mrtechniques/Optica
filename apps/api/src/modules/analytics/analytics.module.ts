import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit/audit.module';
import { DatabaseModule } from '../../database/database.module';
import { AccountingModule } from '../accounting/accounting.module';
import { AnalyticsCacheService } from './analytics-cache.service';
import { AnalyticsController } from './analytics.controller';
import { BranchStaffAnalyticsService } from './branch-staff-analytics.service';
import { ClinicAnalyticsService } from './clinic-analytics.service';
import { CustomerAnalyticsService } from './customer-analytics.service';
import { ExecutiveDashboardService } from './executive-dashboard.service';
import { FinancialAnalyticsService } from './financial-analytics.service';
import { InventoryAnalyticsService } from './inventory-analytics.service';
import { ProcurementAnalyticsService } from './procurement-analytics.service';
import { ReportBuilderService } from './report-builder.service';
import { SalesAnalyticsService } from './sales-analytics.service';
import { SpectacleAnalyticsService } from './spectacle-analytics.service';

@Module({
  imports: [DatabaseModule, AuditModule, AccountingModule],
  controllers: [AnalyticsController],
  providers: [
    AnalyticsCacheService,
    ExecutiveDashboardService,
    SalesAnalyticsService,
    InventoryAnalyticsService,
    ProcurementAnalyticsService,
    ClinicAnalyticsService,
    SpectacleAnalyticsService,
    CustomerAnalyticsService,
    FinancialAnalyticsService,
    BranchStaffAnalyticsService,
    ReportBuilderService,
  ],
  exports: [
    AnalyticsCacheService,
    ExecutiveDashboardService,
    SalesAnalyticsService,
    InventoryAnalyticsService,
    ProcurementAnalyticsService,
    ClinicAnalyticsService,
    SpectacleAnalyticsService,
    CustomerAnalyticsService,
    FinancialAnalyticsService,
    BranchStaffAnalyticsService,
    ReportBuilderService,
  ],
})
export class AnalyticsModule {}
