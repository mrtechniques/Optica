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
  CreatePurchaseReturnDto,
  ListPurchaseReturnsQueryDto,
  RejectPurchaseReturnDto,
} from './dto/procurement.dto';
import { PurchaseReturnsService } from './purchase-returns.service';

@ApiTags('Procurement - Purchase Returns')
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
@Controller('procurement/returns')
export class PurchaseReturnsController {
  constructor(private readonly returnsService: PurchaseReturnsService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'List supplier purchase returns' })
  listReturns(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListPurchaseReturnsQueryDto,
  ) {
    return this.returnsService.listReturns(context, query);
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_RETURN)
  @ApiOperation({ summary: 'Create a DRAFT supplier purchase return' })
  createReturn(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreatePurchaseReturnDto,
  ) {
    return this.returnsService.createReturn(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'Get purchase return details' })
  getReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.getReturnDetails(context, id);
  }

  @Post(':id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_RETURN)
  @ApiOperation({ summary: 'Submit purchase return for approval' })
  submitReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.submitReturn(context, id);
  }

  @Post(':id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_RETURN)
  @ApiOperation({ summary: 'Approve purchase return prior to dispatch' })
  approveReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.approveReturn(context, id);
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_RETURN)
  @ApiOperation({ summary: 'Reject purchase return request' })
  rejectReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectPurchaseReturnDto,
  ) {
    return this.returnsService.rejectReturn(context, id, dto);
  }

  @Post(':id/dispatch')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_DISPATCH_RETURN)
  @ApiOperation({
    summary:
      'Dispatch approved purchase return and deduct stock atomically via InventoryMovementService',
  })
  dispatchReturn(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.dispatchReturn(context, id);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_DISPATCH_RETURN)
  @ApiOperation({ summary: 'Confirm supplier receipt of returned goods' })
  confirmBySupplier(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.returnsService.confirmBySupplier(context, id);
  }
}
