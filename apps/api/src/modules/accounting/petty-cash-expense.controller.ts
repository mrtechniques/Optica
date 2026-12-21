import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { ExpenseApprovalStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  ApproveRejectExpenseDto,
  CreateExpenseCategoryDto,
  CreatePettyCashFundDto,
  CreateShopExpenseDto,
  ReconcilePettyCashDto,
  RecordPettyCashExpenseDto,
  ReplenishPettyCashDto,
} from './dto/petty-cash-expense.dto';
import { PettyCashService } from './petty-cash.service';
import { ShopExpenseService } from './shop-expense.service';

@ApiTags('Accounting - Petty Cash & Shop Expenses')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.ACCOUNTING)
@Controller('accounting')
export class PettyCashExpenseController {
  constructor(
    private readonly pettyCashService: PettyCashService,
    private readonly shopExpenseService: ShopExpenseService,
  ) {}

  // ---------------------------------------------------------------------------
  // Petty Cash Endpoints
  // ---------------------------------------------------------------------------

  @Get('petty-cash/fund')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_PETTY_CASH)
  @ApiOperation({
    summary:
      'Get active branch petty cash fund, transactions & reconciliations',
  })
  getPettyCashFund(@TenantContext() context: FullTenantContext) {
    return this.pettyCashService.getFundSummary(context);
  }

  @Post('petty-cash/fund')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_PETTY_CASH)
  @ApiOperation({
    summary: 'Create or get branch petty cash fund with opening balance',
  })
  createPettyCashFund(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreatePettyCashFundDto,
  ) {
    return this.pettyCashService.createOrGetFund(context, dto);
  }

  @Post('petty-cash/funds/:fundId/replenish')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_PETTY_CASH)
  @ApiOperation({
    summary: 'Replenish branch petty cash fund from Cash or Bank',
  })
  replenishPettyCashFund(
    @TenantContext() context: FullTenantContext,
    @Param('fundId', ParseUUIDPipe) fundId: string,
    @Body() dto: ReplenishPettyCashDto,
  ) {
    return this.pettyCashService.replenishFund(context, fundId, dto);
  }

  @Post('petty-cash/funds/:fundId/expense')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_MANAGE_PETTY_CASH)
  @ApiOperation({
    summary: 'Record a petty cash expense and post accounting voucher',
  })
  recordPettyCashExpense(
    @TenantContext() context: FullTenantContext,
    @Param('fundId', ParseUUIDPipe) fundId: string,
    @Body() dto: RecordPettyCashExpenseDto,
  ) {
    return this.pettyCashService.recordExpense(context, fundId, dto);
  }

  @Post('petty-cash/funds/:fundId/reconcile')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_RECONCILE_PETTY_CASH)
  @ApiOperation({
    summary:
      'Reconcile physical petty cash count and post adjustment if needed',
  })
  reconcilePettyCashFund(
    @TenantContext() context: FullTenantContext,
    @Param('fundId', ParseUUIDPipe) fundId: string,
    @Body() dto: ReconcilePettyCashDto,
  ) {
    return this.pettyCashService.reconcileFund(context, fundId, dto);
  }

  // ---------------------------------------------------------------------------
  // Shop Expenses & Categories Endpoints
  // ---------------------------------------------------------------------------

  @Get('expenses/categories')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_EXPENSES)
  @ApiOperation({ summary: 'List expense categories (auto-seeding defaults)' })
  listExpenseCategories(@TenantContext() context: FullTenantContext) {
    return this.shopExpenseService.listCategories(context.organizationId);
  }

  @Post('expenses/categories')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CREATE_EXPENSES)
  @ApiOperation({ summary: 'Create a custom expense category' })
  createExpenseCategory(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateExpenseCategoryDto,
  ) {
    return this.shopExpenseService.createCategory(context, dto);
  }

  @Get('expenses/summary')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_EXPENSES)
  @ApiOperation({
    summary: 'Get branch-wise and category-wise paid expense summary',
  })
  getExpenseSummary(@TenantContext() context: FullTenantContext) {
    return this.shopExpenseService.getExpenseSummary(context);
  }

  @Get('expenses')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_VIEW_EXPENSES)
  @ApiOperation({ summary: 'List shop expenses in active branch' })
  listExpenses(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: ExpenseApprovalStatus,
    @Query('categoryId') categoryId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.shopExpenseService.listExpenses(context, {
      status,
      categoryId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('expenses')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_CREATE_EXPENSES)
  @ApiOperation({ summary: 'Create a shop expense request (PENDING approval)' })
  createExpense(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateShopExpenseDto,
  ) {
    return this.shopExpenseService.createExpense(context, dto);
  }

  @Post('expenses/:expenseId/decision')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_APPROVE_EXPENSES)
  @ApiOperation({
    summary: 'Approve or reject a shop expense (enforces separation of duties)',
  })
  approveOrRejectExpense(
    @TenantContext() context: FullTenantContext,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Body() dto: ApproveRejectExpenseDto,
  ) {
    return this.shopExpenseService.approveOrRejectExpense(
      context,
      expenseId,
      dto,
    );
  }

  @Post('expenses/:expenseId/pay')
  @RequirePermissions(OPTICA_PERMISSIONS.ACCOUNTING_PAY_EXPENSES)
  @ApiOperation({
    summary: 'Pay an approved shop expense and post double-entry voucher',
  })
  payExpense(
    @TenantContext() context: FullTenantContext,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
  ) {
    return this.shopExpenseService.payExpense(context, expenseId);
  }
}
