import {
  Body,
  Controller,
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
  AccountNature,
  GstEntryDirection,
  VoucherStatus,
  VoucherType,
} from '@prisma/client';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateAccountGroupDto,
  CreateBankAccountDto,
  CreateBankReconciliationDto,
  CreateBankTransactionDto,
  CreateCostCentreDto,
  CreateFiscalYearDto,
  CreateFixedAssetCategoryDto,
  CreateFixedAssetDto,
  CreateGstEntryDto,
  CreateLedgerAccountDto,
  CreateVoucherDto,
  PeriodLockActionDto,
  ReverseVoucherDto,
  RunDepreciationDto,
  SetOpeningBalanceDto,
  SetupAccountingDto,
  UpdateAccountingSettingsDto,
  UpdateDraftVoucherDto,
  UpdateLedgerAccountDto,
} from './dto/accounting.dto';
import { ChartOfAccountsService } from './chart-of-accounts.service';
import { FiscalYearService } from './fiscal-year.service';
import { AccountingPostingService } from './accounting-posting.service';
import { VoucherService } from './voucher.service';
import { GstService } from './gst.service';
import { BankService } from './bank.service';
import { FixedAssetsService } from './fixed-assets.service';
import { ReportsService } from './reports.service';

@ApiTags('Accounting & Finance')
@ApiBearerAuth()
@RequireModule(OPTICA_MODULE_KEYS.ACCOUNTING)
@Controller('accounting')
export class AccountingController {
  constructor(
    private readonly coaService: ChartOfAccountsService,
    private readonly fiscalYearService: FiscalYearService,
    private readonly postingService: AccountingPostingService,
    private readonly voucherService: VoucherService,
    private readonly gstService: GstService,
    private readonly bankService: BankService,
    private readonly fixedAssetsService: FixedAssetsService,
    private readonly reportsService: ReportsService,
  ) {}

  // ---------------------------------------------------------------------------
  // Setup & Settings
  // ---------------------------------------------------------------------------
  @Post('setup')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CREATE_ACCOUNTS)
  @ApiOperation({
    summary:
      'Initialize standard Indian Chart of Accounts and current Fiscal Year',
  })
  setup(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: SetupAccountingDto,
  ) {
    return this.coaService.setupAccounting(ctx.organizationId, ctx.userId, dto);
  }

  @Get('settings')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'Get accounting configuration settings' })
  getSettings(@TenantContext() ctx: FullTenantContext) {
    return this.fiscalYearService.getSettings(ctx.organizationId);
  }

  @Patch('settings')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_PERIODS)
  @ApiOperation({ summary: 'Update accounting approval & fiscal settings' })
  updateSettings(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: UpdateAccountingSettingsDto,
  ) {
    return this.fiscalYearService.updateSettings(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  // ---------------------------------------------------------------------------
  // Dashboard & Audit
  // ---------------------------------------------------------------------------
  @Get('dashboard')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_DASHBOARD)
  @ApiOperation({
    summary: 'Get accounting dashboard KPIs and recent vouchers',
  })
  getDashboard(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getDashboardSummary(
      ctx.organizationId,
      branchId,
    );
  }

  @Get('audit-logs')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_AUDIT_LOGS)
  @ApiOperation({ summary: 'List accounting audit log entries' })
  getAuditLogs(@TenantContext() ctx: FullTenantContext) {
    return this.reportsService.getAuditLogs(ctx.organizationId);
  }

  // ---------------------------------------------------------------------------
  // Account Groups & Ledgers
  // ---------------------------------------------------------------------------
  @Get('groups')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List account groups' })
  listGroups(@TenantContext() ctx: FullTenantContext) {
    return this.coaService.listAccountGroups(ctx.organizationId);
  }

  @Post('groups')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CREATE_ACCOUNTS)
  @ApiOperation({ summary: 'Create a custom account group' })
  createGroup(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateAccountGroupDto,
  ) {
    return this.coaService.createAccountGroup(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('accounts')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List ledger accounts' })
  listAccounts(
    @TenantContext() ctx: FullTenantContext,
    @Query('nature') nature?: AccountNature,
    @Query('activeOnly') activeOnly?: string,
    @Query('search') search?: string,
  ) {
    return this.coaService.listLedgerAccounts(ctx.organizationId, {
      nature,
      activeOnly: activeOnly === 'true',
      search,
    });
  }

  @Get('accounts/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'Get ledger account details' })
  getAccount(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.coaService.getLedgerAccount(ctx.organizationId, id);
  }

  @Post('accounts')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CREATE_ACCOUNTS)
  @ApiOperation({ summary: 'Create a ledger account' })
  createAccount(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateLedgerAccountDto,
  ) {
    return this.coaService.createLedgerAccount(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Patch('accounts/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_UPDATE_ACCOUNTS)
  @ApiOperation({ summary: 'Update a ledger account' })
  updateAccount(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLedgerAccountDto,
  ) {
    return this.coaService.updateLedgerAccount(
      ctx.organizationId,
      ctx.userId,
      id,
      dto,
    );
  }

  @Post('accounts/:id/deactivate')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_DEACTIVATE_ACCOUNTS)
  @ApiOperation({ summary: 'Deactivate a non-system ledger account' })
  deactivateAccount(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.coaService.deactivateLedgerAccount(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  @Get('opening-balances')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List ledger opening balances' })
  listOpeningBalances(
    @TenantContext() ctx: FullTenantContext,
    @Query('fiscalYearId') fiscalYearId?: string,
  ) {
    return this.coaService.listOpeningBalances(
      ctx.organizationId,
      fiscalYearId,
    );
  }

  @Post('opening-balances')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_OPENING_BALANCES)
  @ApiOperation({
    summary: 'Set opening balance for a ledger account in a fiscal year',
  })
  setOpeningBalance(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: SetOpeningBalanceDto,
  ) {
    return this.coaService.setOpeningBalance(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('cost-centres')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List cost centres' })
  listCostCentres(@TenantContext() ctx: FullTenantContext) {
    return this.coaService.listCostCentres(ctx.organizationId);
  }

  @Post('cost-centres')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_COST_CENTRES)
  @ApiOperation({ summary: 'Create a cost centre' })
  createCostCentre(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateCostCentreDto,
  ) {
    return this.coaService.createCostCentre(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  // ---------------------------------------------------------------------------
  // Fiscal Years & Periods
  // ---------------------------------------------------------------------------
  @Get('fiscal-years')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_DASHBOARD)
  @ApiOperation({ summary: 'List fiscal years and monthly accounting periods' })
  listFiscalYears(@TenantContext() ctx: FullTenantContext) {
    return this.fiscalYearService.listFiscalYears(ctx.organizationId);
  }

  @Post('fiscal-years')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_PERIODS)
  @ApiOperation({
    summary: 'Create a fiscal year with monthly accounting periods',
  })
  createFiscalYear(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateFiscalYearDto,
  ) {
    return this.fiscalYearService.createFiscalYear(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Post('periods/:periodId/lock')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_LOCK_PERIODS)
  @ApiOperation({ summary: 'Lock an accounting period to prevent posting' })
  lockPeriod(
    @TenantContext() ctx: FullTenantContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: PeriodLockActionDto,
  ) {
    return this.fiscalYearService.lockPeriod(
      ctx.organizationId,
      ctx.userId,
      periodId,
      dto.reason,
    );
  }

  @Post('periods/:periodId/close')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_LOCK_PERIODS)
  @ApiOperation({ summary: 'Close an accounting period' })
  closePeriod(
    @TenantContext() ctx: FullTenantContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: PeriodLockActionDto,
  ) {
    return this.fiscalYearService.closePeriod(
      ctx.organizationId,
      ctx.userId,
      periodId,
      dto.reason,
    );
  }

  @Post('periods/:periodId/reopen')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_REOPEN_PERIODS)
  @ApiOperation({ summary: 'Reopen a locked or closed accounting period' })
  reopenPeriod(
    @TenantContext() ctx: FullTenantContext,
    @Param('periodId', ParseUUIDPipe) periodId: string,
    @Body() dto: PeriodLockActionDto,
  ) {
    return this.fiscalYearService.reopenPeriod(
      ctx.organizationId,
      ctx.userId,
      periodId,
      dto.reason,
    );
  }

  // ---------------------------------------------------------------------------
  // Vouchers & Double-Entry Workflow
  // ---------------------------------------------------------------------------
  @Get('vouchers')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_VOUCHERS)
  @ApiOperation({ summary: 'List accounting vouchers' })
  listVouchers(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
    @Query('voucherType') voucherType?: VoucherType,
    @Query('status') status?: VoucherStatus,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('search') search?: string,
  ) {
    return this.voucherService.listVouchers(ctx.organizationId, {
      branchId,
      voucherType,
      status,
      fromDate,
      toDate,
      search,
    });
  }

  @Get('vouchers/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_VOUCHERS)
  @ApiOperation({ summary: 'Get voucher details with debit/credit lines' })
  getVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.voucherService.getVoucher(ctx.organizationId, id);
  }

  @Post('vouchers')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CREATE_VOUCHERS)
  @ApiOperation({
    summary: 'Create a double-entry voucher (draft or post immediately)',
  })
  createVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateVoucherDto,
  ) {
    return this.voucherService.createVoucher(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Patch('vouchers/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_UPDATE_DRAFT_VOUCHERS)
  @ApiOperation({ summary: 'Update a draft voucher' })
  updateDraftVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDraftVoucherDto,
  ) {
    return this.voucherService.updateDraftVoucher(
      ctx.organizationId,
      ctx.userId,
      id,
      dto,
    );
  }

  @Post('vouchers/:id/submit')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_SUBMIT_VOUCHERS)
  @ApiOperation({ summary: 'Submit a draft voucher for approval' })
  submitVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.voucherService.submitVoucher(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  @Post('vouchers/:id/approve')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_APPROVE_VOUCHERS)
  @ApiOperation({ summary: 'Approve a pending voucher' })
  approveVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.voucherService.approveVoucher(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  @Post('vouchers/:id/post')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_POST_VOUCHERS)
  @ApiOperation({
    summary: 'Post a draft or approved voucher to the general ledger',
  })
  postVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.voucherService.postVoucher(ctx.organizationId, ctx.userId, id);
  }

  @Post('vouchers/:id/reverse')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_REVERSE_VOUCHERS)
  @ApiOperation({ summary: 'Reverse a posted voucher with a mirror entry' })
  reverseVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReverseVoucherDto,
  ) {
    return this.voucherService.reverseVoucher(
      ctx.organizationId,
      ctx.userId,
      id,
      dto,
    );
  }

  @Post('vouchers/:id/cancel')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CANCEL_VOUCHERS)
  @ApiOperation({ summary: 'Cancel an unposted voucher' })
  cancelVoucher(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.voucherService.cancelVoucher(
      ctx.organizationId,
      ctx.userId,
      id,
    );
  }

  // ---------------------------------------------------------------------------
  // Module Integration Posting Endpoints
  // ---------------------------------------------------------------------------
  @Post('postings/sales-invoice/:invoiceId')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_POST_VOUCHERS)
  @ApiOperation({ summary: 'Idempotently post a SalesInvoice to accounting' })
  postSalesInvoice(
    @TenantContext() ctx: FullTenantContext,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
  ) {
    return this.postingService.postSalesInvoice(
      ctx.organizationId,
      ctx.userId,
      invoiceId,
    );
  }

  @Post('postings/supplier-invoice/:supplierInvoiceId')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_POST_VOUCHERS)
  @ApiOperation({
    summary: 'Idempotently post a SupplierInvoice to accounting',
  })
  postSupplierInvoice(
    @TenantContext() ctx: FullTenantContext,
    @Param('supplierInvoiceId', ParseUUIDPipe) supplierInvoiceId: string,
  ) {
    return this.postingService.postSupplierInvoice(
      ctx.organizationId,
      ctx.userId,
      supplierInvoiceId,
    );
  }

  @Post('postings/sale-payment/:paymentId')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_POST_VOUCHERS)
  @ApiOperation({
    summary: 'Idempotently post a SalePayment receipt to accounting',
  })
  postSalePayment(
    @TenantContext() ctx: FullTenantContext,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    return this.postingService.postSalePayment(
      ctx.organizationId,
      ctx.userId,
      paymentId,
    );
  }

  @Post('postings/lab-order/:labOrderId')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_POST_VOUCHERS)
  @ApiOperation({
    summary: 'Idempotently post a LaboratoryOrder expense to accounting',
  })
  postLabOrderExpense(
    @TenantContext() ctx: FullTenantContext,
    @Param('labOrderId', ParseUUIDPipe) labOrderId: string,
  ) {
    return this.postingService.postLabOrderExpense(
      ctx.organizationId,
      ctx.userId,
      labOrderId,
    );
  }

  // ---------------------------------------------------------------------------
  // GST Registers & Summary
  // ---------------------------------------------------------------------------
  @Get('gst/entries')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_GST)
  @ApiOperation({ summary: 'List GST input and output register entries' })
  listGstEntries(
    @TenantContext() ctx: FullTenantContext,
    @Query('direction') direction?: GstEntryDirection,
    @Query('branchId') branchId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.gstService.listEntries(ctx.organizationId, {
      direction,
      branchId,
      fromDate,
      toDate,
    });
  }

  @Post('gst/entries')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_GST)
  @ApiOperation({ summary: 'Record a GST register entry' })
  createGstEntry(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateGstEntryDto,
  ) {
    return this.gstService.createEntry(ctx.organizationId, ctx.userId, dto);
  }

  @Get('gst/summary')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_GST)
  @ApiOperation({
    summary: 'Get Output vs Input GST and Net GST Payable summary',
  })
  getGstSummary(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.gstService.getSummary(ctx.organizationId, {
      branchId,
      fromDate,
      toDate,
    });
  }

  // ---------------------------------------------------------------------------
  // Bank Accounts & Reconciliation
  // ---------------------------------------------------------------------------
  @Get('bank-accounts')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List organization bank accounts' })
  listBankAccounts(@TenantContext() ctx: FullTenantContext) {
    return this.bankService.listBankAccounts(ctx.organizationId);
  }

  @Post('bank-accounts')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_BANK_ACCOUNTS)
  @ApiOperation({ summary: 'Create a bank account linked to a ledger' })
  createBankAccount(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateBankAccountDto,
  ) {
    return this.bankService.createBankAccount(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('bank-accounts/:id/transactions')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({
    summary: 'List bank statement transactions for a bank account',
  })
  listBankTransactions(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.bankService.listBankTransactions(ctx.organizationId, id);
  }

  @Post('bank-accounts/:id/transactions')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_BANK_ACCOUNTS)
  @ApiOperation({ summary: 'Add a bank statement transaction' })
  addBankTransaction(
    @TenantContext() ctx: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateBankTransactionDto,
  ) {
    return this.bankService.addBankTransaction(
      ctx.organizationId,
      ctx.userId,
      id,
      dto,
    );
  }

  @Get('bank-reconciliations')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List completed bank reconciliations' })
  listReconciliations(
    @TenantContext() ctx: FullTenantContext,
    @Query('bankAccountId') bankAccountId?: string,
  ) {
    return this.bankService.listReconciliations(
      ctx.organizationId,
      bankAccountId,
    );
  }

  @Post('bank-reconciliations')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_RECONCILE_BANK)
  @ApiOperation({
    summary: 'Reconcile bank statement transactions against vouchers',
  })
  reconcileBank(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateBankReconciliationDto,
  ) {
    return this.bankService.reconcileBank(ctx.organizationId, ctx.userId, dto);
  }

  // ---------------------------------------------------------------------------
  // Fixed Assets & Depreciation
  // ---------------------------------------------------------------------------
  @Get('fixed-assets/categories')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List fixed asset categories' })
  listAssetCategories(@TenantContext() ctx: FullTenantContext) {
    return this.fixedAssetsService.listCategories(ctx.organizationId);
  }

  @Post('fixed-assets/categories')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_FIXED_ASSETS)
  @ApiOperation({ summary: 'Create a fixed asset category' })
  createAssetCategory(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateFixedAssetCategoryDto,
  ) {
    return this.fixedAssetsService.createCategory(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Get('fixed-assets')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_ACCOUNTS)
  @ApiOperation({ summary: 'List fixed assets with net book value' })
  listAssets(@TenantContext() ctx: FullTenantContext) {
    return this.fixedAssetsService.listAssets(ctx.organizationId);
  }

  @Post('fixed-assets')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_FIXED_ASSETS)
  @ApiOperation({ summary: 'Register a fixed asset' })
  createAsset(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: CreateFixedAssetDto,
  ) {
    return this.fixedAssetsService.createAsset(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  @Post('fixed-assets/depreciate')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_FIXED_ASSETS)
  @ApiOperation({
    summary: 'Run monthly depreciation and post DEPRECIATION voucher',
  })
  runDepreciation(
    @TenantContext() ctx: FullTenantContext,
    @Body() dto: RunDepreciationDto,
  ) {
    return this.fixedAssetsService.runDepreciation(
      ctx.organizationId,
      ctx.userId,
      dto,
    );
  }

  // ---------------------------------------------------------------------------
  // Financial Reports & Ledgers
  // ---------------------------------------------------------------------------
  @Get('reports/trial-balance')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Trial Balance' })
  getTrialBalance(
    @TenantContext() ctx: FullTenantContext,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getTrialBalance(ctx.organizationId, {
      fromDate,
      toDate,
      branchId,
    });
  }

  @Get('reports/profit-loss')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Profit & Loss statement' })
  getProfitAndLoss(
    @TenantContext() ctx: FullTenantContext,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getProfitAndLoss(ctx.organizationId, {
      fromDate,
      toDate,
      branchId,
    });
  }

  @Get('reports/balance-sheet')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Balance Sheet' })
  getBalanceSheet(
    @TenantContext() ctx: FullTenantContext,
    @Query('toDate') toDate?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getBalanceSheet(ctx.organizationId, {
      toDate,
      branchId,
    });
  }

  @Get('reports/cash-flow')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Cash Flow statement' })
  getCashFlow(
    @TenantContext() ctx: FullTenantContext,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getCashFlow(ctx.organizationId, {
      fromDate,
      toDate,
      branchId,
    });
  }

  @Get('reports/ledger/:ledgerAccountId')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_LEDGERS)
  @ApiOperation({ summary: 'Generate General Ledger account statement' })
  getLedgerStatement(
    @TenantContext() ctx: FullTenantContext,
    @Param('ledgerAccountId', ParseUUIDPipe) ledgerAccountId: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getLedgerStatement(
      ctx.organizationId,
      ledgerAccountId,
      { fromDate, toDate, branchId },
    );
  }

  @Get('reports/day-book')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Day Book register' })
  getDayBook(
    @TenantContext() ctx: FullTenantContext,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('branchId') branchId?: string,
    @Query('voucherType') voucherType?: VoucherType,
  ) {
    return this.reportsService.getDayBook(ctx.organizationId, {
      fromDate,
      toDate,
      branchId,
      voucherType,
    });
  }

  @Get('reports/receivables-aging')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Accounts Receivable aging report' })
  getReceivablesAging(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getReceivablesAging(
      ctx.organizationId,
      branchId,
    );
  }

  @Get('reports/payables-aging')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_REPORTS)
  @ApiOperation({ summary: 'Generate Accounts Payable aging report' })
  getPayablesAging(
    @TenantContext() ctx: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.reportsService.getPayablesAging(ctx.organizationId, branchId);
  }
}
