import {
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import { InvoiceType, SalesInvoiceStatus } from '@prisma/client';
import type { Response } from 'express';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { InvoicesService } from './invoices.service';

@ApiTags('Sales Invoices')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.SALES)
@Controller('sales/invoices')
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_INVOICE_VIEW)
  @ApiOperation({ summary: 'List issued sales invoices and credit notes' })
  listInvoices(
    @TenantContext() context: FullTenantContext,
    @Query('invoiceType') invoiceType?: InvoiceType,
    @Query('status') status?: SalesInvoiceStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.invoicesService.listInvoices(context, {
      invoiceType,
      status,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get('accounting-feed')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_EXPORT)
  @ApiOperation({ summary: 'Get sales accounting integration feed' })
  getAccountingFeed(
    @TenantContext() context: FullTenantContext,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.invoicesService.getAccountingFeed(context, { from, to });
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_INVOICE_VIEW)
  @ApiOperation({ summary: 'Get sales invoice details' })
  getInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invoicesService.getInvoice(context, id);
  }

  @Get(':id/print')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_INVOICE_PRINT)
  @Header('Content-Type', 'text/html; charset=utf-8')
  @ApiOperation({ summary: 'Render printable HTML invoice' })
  async printInvoice(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const invoice = await this.invoicesService.getInvoice(context, id);
    return this.invoicesService.renderPrintableHtml(invoice);
  }

  @Get(':id/pdf')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_INVOICE_PRINT)
  @ApiOperation({ summary: 'Download sales invoice as PDF' })
  async downloadInvoicePdf(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const invoice = await this.invoicesService.getInvoice(context, id);
    const buffer = this.invoicesService.generateSimplePdfBuffer(invoice);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${invoice.invoiceNumber}.pdf"`,
    );
    res.send(buffer);
  }
}
