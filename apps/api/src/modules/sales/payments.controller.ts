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
import { SalePaymentMethod } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { AddSalePaymentDto, ReversePaymentDto } from './dto/sales.dto';
import { PaymentsService } from './payments.service';

@ApiTags('Sales Payments')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.SALES)
@Controller('sales/payments')
export class PaymentsController {
  constructor(private readonly paymentsService: PaymentsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'List collected sale payments in active branch' })
  listPayments(
    @TenantContext() context: FullTenantContext,
    @Query('paymentMethod') paymentMethod?: SalePaymentMethod,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.paymentsService.listPayments(context, {
      paymentMethod,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post('sales/:saleId')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_COLLECT_PAYMENT)
  @ApiOperation({ summary: 'Collect a payment against a sale balance' })
  addPayment(
    @TenantContext() context: FullTenantContext,
    @Param('saleId', ParseUUIDPipe) saleId: string,
    @Body() dto: AddSalePaymentDto,
  ) {
    return this.paymentsService.addPaymentToSale(context, saleId, dto);
  }

  @Post(':paymentId/reverse')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_REVERSE_PAYMENT)
  @ApiOperation({
    summary: 'Reverse a collected payment and restore sale balance',
  })
  reversePayment(
    @TenantContext() context: FullTenantContext,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Body() dto: ReversePaymentDto,
  ) {
    return this.paymentsService.reversePayment(context, paymentId, dto);
  }
}
