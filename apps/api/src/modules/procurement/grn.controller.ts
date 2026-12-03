import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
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
  type SecurityRequestContext,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  AcceptGrnDto,
  CreateGrnDto,
  ListGrnsQueryDto,
  RejectGrnDto,
} from './dto/procurement.dto';
import { GrnService } from './grn.service';

@ApiTags('Procurement - GRN')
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
@Controller('procurement/grn')
export class GrnController {
  constructor(private readonly grnService: GrnService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'List Goods Received Notes (GRNs)' })
  listGrns(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListGrnsQueryDto,
  ) {
    return this.grnService.listGrns(context, query);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_GRN)
  @ApiOperation({
    summary:
      'Create a Goods Received Note against an approved or partially received PO',
  })
  createGrn(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateGrnDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.grnService.createGrn(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'Get GRN details, inspection counts, and batches' })
  getGrn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.grnService.getGrnDetails(context, id);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_INSPECT_GRN)
  @ApiOperation({ summary: 'Submit GRN for quality inspection' })
  submitGrn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.grnService.submitForInspection(context, id);
  }

  @Post(':id/accept')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_ACCEPT_GRN)
  @ApiOperation({
    summary:
      'Accept GRN accepted quantities and post stock + batches atomically via InventoryMovementService',
  })
  acceptGrn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AcceptGrnDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.grnService.acceptGrn(context, id, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_REJECT_GRN)
  @ApiOperation({ summary: 'Reject GRN without posting to inventory' })
  rejectGrn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectGrnDto,
  ) {
    return this.grnService.rejectGrn(context, id, dto);
  }
}
