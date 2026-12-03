import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  CONTEXT_HEADERS,
  OPTICA_MODULE_KEYS,
  OPTICA_PERMISSIONS,
} from '@optica/shared';
import {
  type FullTenantContext,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateSupplierInvoiceDto,
  DisputeSupplierInvoiceDto,
  ListSupplierInvoicesQueryDto,
  UpdateSupplierInvoiceDto,
} from './dto/procurement.dto';
import { SupplierInvoicesService } from './supplier-invoices.service';

@ApiTags('Procurement - Supplier Invoices')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
  description: 'Optional target organization UUID',
})
@ApiHeader({
  name: CONTEXT_HEADERS.BRANCH_ID,
  required: false,
  description: 'Optional branch context UUID',
})
@RequireModule(OPTICA_MODULE_KEYS.PURCHASES)
@Controller('procurement/invoices')
export class SupplierInvoicesController {
  constructor(private readonly invoicesService: SupplierInvoicesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'List recorded supplier invoice references' })
  listInvoices(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListSupplierInvoicesQueryDto,
  ) {
    return this.invoicesService.listInvoices(context, query);
  }

  @Get('accounting-feed')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_MANAGE_SUPPLIER_INVOICES)
  @ApiOperation({
    summary:
      'Verified payables integration feed for future Accounting & Finance module',
  })
  getAccountingFeed(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.invoicesService.getAccountingIntegrationFeed(context, branchId);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_MANAGE_SUPPLIER_INVOICES)
  @ApiOperation({ summary: 'Record a vendor invoice reference' })
  createInvoice(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateSupplierInvoiceDto,
  ) {
    return this.invoicesService.createInvoice(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'Get supplier invoice record details' })
  getInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoicesService.getInvoiceDetails(context, id);
  }

  @Patch(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_MANAGE_SUPPLIER_INVOICES)
  @ApiOperation({ summary: 'Update unverified supplier invoice metadata' })
  updateInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierInvoiceDto,
  ) {
    return this.invoicesService.updateInvoice(context, id, dto);
  }

  @Post(':id/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_MANAGE_SUPPLIER_INVOICES)
  @ApiOperation({
    summary:
      'Verify supplier invoice and mark ready for accounting integration',
  })
  verifyInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoicesService.verifyInvoice(context, id);
  }

  @Post(':id/dispute')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_MANAGE_SUPPLIER_INVOICES)
  @ApiOperation({ summary: 'Mark supplier invoice disputed with reason' })
  disputeInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DisputeSupplierInvoiceDto,
  ) {
    return this.invoicesService.disputeInvoice(context, id, dto);
  }
}
