import { Body, Controller, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { OPTICA_MODULE_KEYS, OPTICA_PERMISSIONS } from '@optica/shared';
import {
  type FullTenantContext,
  RequireBranch,
  RequireModule,
  RequirePermissions,
  TenantContext,
} from '../../common/decorators/security.decorators';
import {
  CompleteDeliveryDto,
  CreateQualityInspectionDto,
  CreateRemakeDto,
  OverrideQualityInspectionDto,
  UpdateAssemblyDto,
} from './dto/spectacle-orders.dto';
import { OrderFulfillmentService } from './order-fulfillment.service';

@ApiTags('Spectacle Order Fulfillment')
@ApiBearerAuth()
@RequireBranch()
@RequireModule(OPTICA_MODULE_KEYS.ORDERS)
@Controller('spectacle-orders/:id')
export class OrderFulfillmentController {
  constructor(private readonly fulfillmentService: OrderFulfillmentService) {}

  @Post('inspection')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_PERFORM_QUALITY_CHECK)
  @ApiOperation({
    summary: 'Record quality inspection checklist for spectacle order',
  })
  createInspection(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateQualityInspectionDto,
  ) {
    return this.fulfillmentService.createInspection(context, id, dto);
  }

  @Post('inspection/:inspectionId/override')
  @RequirePermissions(
    OPTICA_PERMISSIONS.SPECTACLE_ORDERS_OVERRIDE_QUALITY_FAILURE,
  )
  @ApiOperation({ summary: 'Override failed quality inspection with reason' })
  overrideInspection(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('inspectionId', ParseUUIDPipe) inspectionId: string,
    @Body() dto: OverrideQualityInspectionDto,
  ) {
    return this.fulfillmentService.overrideInspection(
      context,
      id,
      inspectionId,
      dto,
    );
  }

  @Post('assembly')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_ASSEMBLE)
  @ApiOperation({ summary: 'Record frame assembly and fitting completion' })
  recordAssembly(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAssemblyDto,
  ) {
    return this.fulfillmentService.recordAssembly(context, id, dto);
  }

  @Post('delivery')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_DELIVER)
  @ApiOperation({
    summary: 'Complete spectacle order delivery and issue warranty',
  })
  completeDelivery(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CompleteDeliveryDto,
  ) {
    return this.fulfillmentService.completeDelivery(context, id, dto);
  }

  @Post('remakes')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_CREATE_REMAKE)
  @ApiOperation({ summary: 'Create a spectacle remake request' })
  createRemake(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateRemakeDto,
  ) {
    return this.fulfillmentService.createRemake(context, id, dto);
  }

  @Post('remakes/:remakeId/approve')
  @RequirePermissions(OPTICA_PERMISSIONS.SPECTACLE_ORDERS_APPROVE_REMAKE)
  @ApiOperation({ summary: 'Approve a spectacle remake request' })
  approveRemake(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('remakeId', ParseUUIDPipe) remakeId: string,
  ) {
    return this.fulfillmentService.approveRemake(context, id, remakeId);
  }
}
