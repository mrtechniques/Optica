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
import { QuotationStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import { CreateQuotationDto, UpdateQuotationDto } from './dto/sales.dto';
import { QuotationsService } from './quotations.service';

@ApiTags('Sales Quotations')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.SALES)
@Controller('sales/quotations')
export class QuotationsController {
  constructor(private readonly quotationsService: QuotationsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'List sales quotations in active branch' })
  listQuotations(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: QuotationStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.quotationsService.listQuotations(context, {
      status,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_READ)
  @ApiOperation({ summary: 'Get sales quotation details' })
  getQuotation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quotationsService.getQuotation(context, id);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_QUOTATION_CREATE)
  @ApiOperation({ summary: 'Create a sales quotation without deducting stock' })
  createQuotation(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateQuotationDto,
  ) {
    return this.quotationsService.createQuotation(context, dto);
  }

  @Patch(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_QUOTATION_CREATE)
  @ApiOperation({ summary: 'Update a draft or sent sales quotation' })
  updateQuotation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuotationDto,
  ) {
    return this.quotationsService.updateQuotation(context, id, dto);
  }

  @Post(':id/send')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_QUOTATION_CREATE)
  @ApiOperation({ summary: 'Mark quotation as sent' })
  sendQuotation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quotationsService.transitionStatus(context, id, 'SENT');
  }

  @Post(':id/accept')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_QUOTATION_CREATE)
  @ApiOperation({ summary: 'Mark quotation as accepted' })
  acceptQuotation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quotationsService.transitionStatus(context, id, 'ACCEPTED');
  }

  @Post(':id/reject')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_QUOTATION_CREATE)
  @ApiOperation({ summary: 'Mark quotation as rejected' })
  rejectQuotation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quotationsService.transitionStatus(context, id, 'REJECTED');
  }

  @Post(':id/convert')
  @RequirePermissions(OPTICA_PERMISSIONS.SALES_QUOTATION_CONVERT)
  @ApiOperation({ summary: 'Convert quotation to a draft sale' })
  convertQuotation(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.quotationsService.convertToSale(context, id);
  }
}
