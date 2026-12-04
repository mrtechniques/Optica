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
import { SpectacleOrderStatus } from '@prisma/client';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  AddFittingMeasurementDto,
  AddLensConfigDto,
  CreateSpectacleOrderDto,
  SelectFrameDto,
} from './dto/spectacle-orders.dto';
import { SpectacleOrdersService } from './spectacle-orders.service';

@ApiTags('Spectacle Orders')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.ORDERS)
@Controller('spectacle-orders')
export class SpectacleOrdersController {
  constructor(private readonly ordersService: SpectacleOrdersService) {}

  @Get('dashboard')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'Get branch spectacle orders dashboard metrics' })
  getDashboard(@TenantContext() context: FullTenantContext) {
    return this.ordersService.getDashboardSummary(context);
  }

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'List spectacle orders in active branch' })
  listOrders(
    @TenantContext() context: FullTenantContext,
    @Query('status') status?: SpectacleOrderStatus,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ordersService.listOrders(context, {
      status,
      search,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Post()
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_CREATE)
  @ApiOperation({
    summary: 'Create a draft spectacle order with immutable Rx snapshot',
  })
  createOrder(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateSpectacleOrderDto,
  ) {
    return this.ordersService.createOrder(context, dto);
  }

  @Get(':id')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'Get spectacle order details' })
  getOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.getOrder(context, id);
  }

  @Post(':id/confirm')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_CONFIRM)
  @ApiOperation({ summary: 'Confirm a draft spectacle order' })
  confirmOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.confirmOrder(context, id);
  }

  @Post(':id/hold')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_UPDATE)
  @ApiOperation({ summary: 'Place spectacle order on hold' })
  holdOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.holdOrder(context, id);
  }

  @Post(':id/resume')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_UPDATE)
  @ApiOperation({ summary: 'Resume a held spectacle order' })
  resumeOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.resumeOrder(context, id);
  }

  @Post(':id/cancel')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_CANCEL)
  @ApiOperation({
    summary: 'Cancel spectacle order and release reserved frame stock',
  })
  cancelOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.cancelOrder(context, id);
  }

  @Post(':id/frame')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_MANAGE_FRAME)
  @ApiOperation({
    summary: 'Select and optionally reserve a frame for the order',
  })
  selectFrame(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SelectFrameDto,
  ) {
    return this.ordersService.selectFrame(context, id, dto);
  }

  @Post(':id/lenses')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_MANAGE_LENS)
  @ApiOperation({ summary: 'Add lens configuration to the spectacle order' })
  addLens(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddLensConfigDto,
  ) {
    return this.ordersService.addLensConfiguration(context, id, dto);
  }

  @Post(':id/measurements')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_MANAGE_MEASUREMENTS)
  @ApiOperation({ summary: 'Record or revise versioned fitting measurement' })
  addMeasurement(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AddFittingMeasurementDto,
  ) {
    return this.ordersService.addMeasurement(context, id, dto);
  }

  @Get(':id/measurements')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_VIEW)
  @ApiOperation({ summary: 'List fitting measurement versions for order' })
  listMeasurements(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.ordersService.listMeasurements(context, id);
  }
}
