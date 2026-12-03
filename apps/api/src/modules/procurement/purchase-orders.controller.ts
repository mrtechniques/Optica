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
  ApprovalRemarksDto,
  CancelPurchaseOrderDto,
  CreatePurchaseOrderDto,
  ListPurchaseOrdersQueryDto,
  RejectPurchaseOrderDto,
  UpdatePurchaseOrderDto,
} from './dto/procurement.dto';
import { PurchaseOrderApprovalService } from './purchase-order-approval.service';
import { PurchaseOrdersService } from './purchase-orders.service';

@ApiTags('Procurement - Purchase Orders')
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
@Controller('procurement')
export class PurchaseOrdersController {
  constructor(
    private readonly purchaseOrdersService: PurchaseOrdersService,
    private readonly approvalService: PurchaseOrderApprovalService,
  ) {}

  @Get('dashboard')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({
    summary: 'Get real-time procurement metrics and recent activity',
  })
  getDashboard(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.purchaseOrdersService.getProcurementDashboard(
      context,
      branchId,
    );
  }

  @Get('purchase-orders')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'List branch-scoped purchase orders' })
  listOrders(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListPurchaseOrdersQueryDto,
  ) {
    return this.purchaseOrdersService.listPurchaseOrders(context, query);
  }

  @Post('purchase-orders')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_PO)
  @ApiOperation({ summary: 'Create a DRAFT purchase order' })
  createOrder(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreatePurchaseOrderDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.purchaseOrdersService.createPurchaseOrder(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get('purchase-orders/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'Get full purchase order details and line items' })
  getOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.purchaseOrdersService.getPurchaseOrderDetails(context, id);
  }

  @Patch('purchase-orders/:id')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_UPDATE_PO)
  @ApiOperation({ summary: 'Update a DRAFT purchase order' })
  updateOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseOrderDto,
  ) {
    return this.purchaseOrdersService.updatePurchaseOrder(context, id, dto);
  }

  @Post('purchase-orders/:id/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_SUBMIT_PO)
  @ApiOperation({ summary: 'Submit a DRAFT purchase order for approval' })
  submitOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApprovalRemarksDto,
  ) {
    return this.approvalService.submit(context, id, dto);
  }

  @Post('purchase-orders/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_PO)
  @ApiOperation({
    summary:
      'Approve a submitted purchase order (enforces organization self-approval policy)',
  })
  approveOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApprovalRemarksDto,
  ) {
    return this.approvalService.approve(context, id, dto);
  }

  @Post('purchase-orders/:id/reject')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_REJECT_PO)
  @ApiOperation({ summary: 'Reject a submitted purchase order with reason' })
  rejectOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectPurchaseOrderDto,
  ) {
    return this.approvalService.reject(context, id, dto);
  }

  @Post('purchase-orders/:id/reopen')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_UPDATE_PO)
  @ApiOperation({
    summary: 'Reopen rejected or unreceived PO as controlled revision DRAFT',
  })
  reopenOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApprovalRemarksDto,
  ) {
    return this.approvalService.reopen(context, id, dto);
  }

  @Post('purchase-orders/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_CANCEL_PO)
  @ApiOperation({ summary: 'Cancel an unreceived purchase order' })
  cancelOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelPurchaseOrderDto,
  ) {
    return this.approvalService.cancel(context, id, dto);
  }

  @Post('purchase-orders/:id/close')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_PO)
  @ApiOperation({
    summary: 'Close a received purchase order after verification',
  })
  closeOrder(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApprovalRemarksDto,
  ) {
    return this.approvalService.close(context, id, dto);
  }

  @Get('purchase-orders/:id/history')
  @RequirePermissions(OPTICA_PERMISSIONS.PROCUREMENT_VIEW)
  @ApiOperation({ summary: 'Get audit trail of PO approval actions' })
  getHistory(
    @TenantContext() context: FullTenantContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.approvalService.getHistory(context, id);
  }
}
