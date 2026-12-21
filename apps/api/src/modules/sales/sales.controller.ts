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
import { SalePaymentStatus, SaleStatus, SaleType } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { CreditManagementService } from './credit-management.service';
import {
  CheckoutSaleDto,
  CollectCustomerCreditDto,
  CreateDraftSaleDto,
  UpdateCustomerCreditSettingsDto,
  VoidSaleDto,
} from './dto/sales.dto';
import { SalesService } from './sales.service';

@ApiTags('Sales & POS')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.SALES)
@Controller('sales')
export class SalesController {
  constructor(
    private readonly salesService: SalesService,
    private readonly creditService: CreditManagementService,
  ) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'List sales in active branch' })
  listSales(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: SaleStatus,
    @Query('paymentStatus') paymentStatus?: SalePaymentStatus,
    @Query('saleType') saleType?: SaleType,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.salesService.listSales(context, {
      status,
      paymentStatus,
      saleType,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('pos/barcode')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({
    summary: 'Lookup POS product/variant by barcode, SKU, or name',
  })
  lookupBarcode(
    @TenantContext() context: FullTenantContext,
    @Query('code') code: string,
  ) {
    return this.salesService.lookupPosBarcode(context, code);
  }

  @Get('reports/summary')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_REPORTS_VIEW)
  @ApiOperation({
    summary: 'Get backend-calculated sales & GST summary report',
  })
  getReportsSummary(
    @TenantContext() context: FullTenantContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.salesService.getReportsSummary(context, { from, to });
  }

  @Get('credit/dashboard')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_VIEW_CREDIT_DASHBOARD)
  @ApiOperation({ summary: 'Get customer credit dashboard & ageing buckets' })
  getCreditDashboard(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.creditService.getCreditDashboard(context, branchId);
  }

  @Get('credit/customers/:customerId')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_VIEW_CREDIT_DASHBOARD)
  @ApiOperation({ summary: 'Get customer credit ledger & payment history' })
  getCustomerCreditLedger(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ) {
    return this.creditService.getCustomerCreditLedger(context, customerId);
  }

  @Post('credit/collect')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_COLLECT_PAYMENT)
  @ApiOperation({
    summary: 'Collect customer credit payment across open invoices',
  })
  collectCustomerCredit(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CollectCustomerCreditDto,
  ) {
    return this.creditService.collectCustomerCredit(context, dto);
  }

  @Patch('credit/customers/:customerId/settings')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_ISSUE_CREDIT)
  @ApiOperation({
    summary: 'Update customer credit limit, credit days & block status',
  })
  updateCustomerCreditSettings(
    @TenantContext() context: FullTenantContext,
    @Param('customerId', ParseUUIDPipe) customerId: string,
    @Body() dto: UpdateCustomerCreditSettingsDto,
  ) {
    return this.creditService.updateCustomerCreditSettings(
      context,
      customerId,
      dto,
    );
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({
    summary: 'Get sale details with items, invoice, and payments',
  })
  getSale(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.salesService.getSale(context, id);
  }

  @Post('draft')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_CREATE)
  @ApiOperation({ summary: 'Create a draft POS sale without deducting stock' })
  createDraft(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateDraftSaleDto,
  ) {
    return this.salesService.createDraftSale(context, dto);
  }

  @Post('checkout')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_CHECKOUT)
  @ApiOperation({
    summary:
      'Complete POS checkout, deduct stock, collect payments, and issue invoice',
  })
  checkout(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CheckoutSaleDto,
  ) {
    return this.salesService.checkoutSale(context, dto);
  }

  @Post(':id/void')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_VOID)
  @ApiOperation({ summary: 'Void a sale and reverse stock movements' })
  voidSale(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VoidSaleDto,
  ) {
    return this.salesService.voidSale(context, id, dto);
  }
}
