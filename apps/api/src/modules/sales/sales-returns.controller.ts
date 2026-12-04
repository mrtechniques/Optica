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
import { SalesReturnStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CheckoutSaleDto,
  CreateSalesReturnDto,
  IssueRefundDto,
} from './dto/sales.dto';
import { SalesReturnsService } from './sales-returns.service';

@ApiTags('Sales Returns & Refunds')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.SALES)
@Controller('sales/returns')
export class SalesReturnsController {
  constructor(private readonly returnsService: SalesReturnsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'List sales returns in active branch' })
  listReturns(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: SalesReturnStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.returnsService.listReturns(context, {
      status,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'Get sales return details' })
  getReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.getReturn(context, id);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_RETURN_CREATE)
  @ApiOperation({ summary: 'Create a draft sales return' })
  createReturn(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateSalesReturnDto,
  ) {
    return this.returnsService.createReturn(context, dto);
  }

  @Post(':id/approve')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_RETURN_APPROVE)
  @ApiOperation({
    summary: 'Approve sales return, restock items, and issue credit note',
  })
  approveReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.approveReturn(context, id);
  }

  @Post(':id/refund')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_REFUND_ISSUE)
  @ApiOperation({ summary: 'Issue a refund for an approved sales return' })
  issueRefund(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: IssueRefundDto,
  ) {
    return this.returnsService.issueRefund(context, id, dto);
  }

  @Post(':id/exchange')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_CHECKOUT)
  @ApiOperation({
    summary: 'Create an exchange sale linked to an approved sales return',
  })
  createExchange(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CheckoutSaleDto,
  ) {
    return this.returnsService.createExchangeSale(context, id, dto);
  }
}
