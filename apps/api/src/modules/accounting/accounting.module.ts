import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { AuditModule } from '../../core/audit/audit.module';
import { AccountingController } from './accounting.controller';
import { ChartOfAccountsService } from './chart-of-accounts.service';
import { FiscalYearService } from './fiscal-year.service';
import { AccountingPostingService } from './accounting-posting.service';
import { VoucherService } from './voucher.service';
import { GstService } from './gst.service';
import { BankService } from './bank.service';
import { FixedAssetsService } from './fixed-assets.service';
import { ReportsService } from './reports.service';

@Module({
  imports: [DatabaseModule, AuditModule],
  controllers: [AccountingController],
  providers: [
    ChartOfAccountsService,
    FiscalYearService,
    AccountingPostingService,
    VoucherService,
    GstService,
    BankService,
    FixedAssetsService,
    ReportsService,
  ],
  exports: [
    ChartOfAccountsService,
    FiscalYearService,
    AccountingPostingService,
    VoucherService,
    GstService,
    BankService,
    FixedAssetsService,
    ReportsService,
  ],
})
export class AccountingModule {}
