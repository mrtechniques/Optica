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
import { LaboratoryOrderStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CreateLaboratoryOrderDto,
  ReceiveLabOrderDto,
  UpdateLabOrderStatusDto,
} from './dto/spectacle-orders.dto';
import { LaboratoryOrdersService } from './laboratory-orders.service';

@ApiTags('Laboratory Orders')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.LABORATORIES)
@Controller('lab-orders')
export class LaboratoryOrdersController {
  constructor(private readonly labOrdersService: LaboratoryOrdersService) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({
    summary: 'List outsourced laboratory orders in active branch',
  })
  listLabOrders(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: LaboratoryOrderStatus,
    @Query('labId') labId?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.labOrdersService.listLabOrders(context, {
      status,
      labId,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_CREATE_LAB_ORDER)
  @ApiOperation({
    summary: 'Create a laboratory order from spectacle order lens configs',
  })
  createLabOrder(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateLaboratoryOrderDto,
  ) {
    return this.labOrdersService.createLabOrder(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'Get laboratory order details and status history' })
  getLabOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.labOrdersService.getLabOrder(context, id);
  }

  @Post(':id/dispatch')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_DISPATCH_LAB_ORDER)
  @ApiOperation({
    summary: 'Dispatch laboratory order (prevents duplicate dispatch)',
  })
  dispatchLabOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.labOrdersService.dispatchLabOrder(context, id);
  }

  @Post(':id/status')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_UPDATE_LAB_STATUS)
  @ApiOperation({ summary: 'Update laboratory processing status' })
  updateStatus(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLabOrderStatusDto,
  ) {
    return this.labOrdersService.updateStatus(context, id, dto);
  }

  @Post(':id/receive')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_RECEIVE_LAB_ORDER)
  @ApiOperation({
    summary: 'Record partial or full receipt of laboratory order',
  })
  receiveLabOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceiveLabOrderDto,
  ) {
    return this.labOrdersService.receiveLabOrder(context, id, dto);
  }
}
