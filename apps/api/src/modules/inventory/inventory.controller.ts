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
  CancelTransferDto,
  CreateBatchDto,
  CreateStockAdjustmentDto,
  CreateTransferDto,
  ListBatchesQueryDto,
  ListInventoryQueryDto,
  ListMovementsQueryDto,
  ListTransfersQueryDto,
  OpeningStockDto,
  ReceiveTransferDto,
  UpdateTransferDto,
} from './dto/inventory.dto';
import { InventoryBatchService } from './inventory-batch.service';
import { InventoryService } from './inventory.service';
import { StockAdjustmentService } from './stock-adjustment.service';
import { StockTransferService } from './stock-transfer.service';

@ApiTags('Optical Inventory')
@ApiBearerAuth()
@ApiHeader({
  name: CONTEXT_HEADERS.ORGANIZATION_ID,
  required: false,
})
@ApiHeader({
  name: CONTEXT_HEADERS.BRANCH_ID,
  required: false,
})
@RequireModule(OPTICA_MODULE_KEYS.INVENTORY)
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly adjustmentService: StockAdjustmentService,
    private readonly transferService: StockTransferService,
    private readonly batchService: InventoryBatchService,
  ) {}

  @Get()
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_READ)
  @ApiOperation({ summary: 'List branch-specific stock balances' })
  listInventory(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListInventoryQueryDto,
  ) {
    return this.inventoryService.listInventory(context, query);
  }

  @Get('summary')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_READ)
  @ApiOperation({ summary: 'Get branch or consolidated inventory summary' })
  getSummary(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.inventoryService.getSummary(context, branchId);
  }

  @Get('movements')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_VIEW_MOVEMENTS)
  @ApiOperation({ summary: 'Inspect immutable stock movement ledger' })
  listMovements(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListMovementsQueryDto,
  ) {
    return this.inventoryService.listMovements(context, query);
  }

  @Post('opening-stock')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_ADJUST)
  @ApiOperation({ summary: 'Record opening stock for a variant in a branch' })
  recordOpeningStock(
    @TenantContext() context: FullTenantContext,
    @Body() dto: OpeningStockDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.inventoryService.recordOpeningStock(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get('adjustments')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_VIEW_MOVEMENTS)
  @ApiOperation({ summary: 'List stock adjustment records' })
  listAdjustments(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.adjustmentService.listAdjustments(context, branchId);
  }

  @Post('adjustments')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_ADJUST)
  @ApiOperation({
    summary:
      'Perform authorized stock adjustment (increase, decrease, damage, expiry, correction)',
  })
  createAdjustment(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateStockAdjustmentDto,
    @Req() req: SecurityRequestContext,
  ) {
    return this.adjustmentService.createAdjustment(context, dto, {
      ipAddress: req.ip ?? req.socket?.remoteAddress,
      requestId: req.requestId,
    });
  }

  @Get('low-stock')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_VIEW_LOW_STOCK)
  @ApiOperation({
    summary: 'List products below reorder level or out of stock',
  })
  getLowStockAlerts(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.inventoryService.getLowStockAlerts(context, branchId);
  }

  @Get('valuation')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_VIEW_VALUATION)
  @ApiOperation({
    summary: 'Get weighted-average-cost inventory valuation report',
  })
  getValuationReport(
    @TenantContext() context: FullTenantContext,
    @Query('branchId') branchId?: string,
  ) {
    return this.inventoryService.getValuationReport(context, branchId);
  }

  @Get('batches')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_READ)
  @ApiOperation({ summary: 'List branch inventory batches' })
  listBatches(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListBatchesQueryDto,
  ) {
    return this.batchService.listBatches(context, query);
  }

  @Post('batches')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_MANAGE_BATCHES)
  @ApiOperation({
    summary: 'Register a tracked batch with optional expiry date',
  })
  createBatch(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateBatchDto,
  ) {
    return this.batchService.createBatch(context, dto);
  }

  @Get('expiring')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_VIEW_LOW_STOCK)
  @ApiOperation({ summary: 'List expired and soon-to-expire stock batches' })
  listExpiringBatches(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListBatchesQueryDto,
  ) {
    return this.batchService.listExpiringBatches(context, query);
  }

  @Get('transfers')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_READ)
  @ApiOperation({ summary: 'List inter-branch stock transfers' })
  listTransfers(
    @TenantContext() context: FullTenantContext,
    @Query() query: ListTransfersQueryDto,
  ) {
    return this.transferService.listTransfers(context, query);
  }

  @Post('transfers')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_CREATE)
  @ApiOperation({ summary: 'Create a DRAFT branch-to-branch stock transfer' })
  createTransfer(
    @TenantContext() context: FullTenantContext,
    @Body() dto: CreateTransferDto,
  ) {
    return this.transferService.createTransfer(context, dto);
  }

  @Get('transfers/:transferId')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_READ)
  @ApiOperation({ summary: 'Get stock transfer details and item quantities' })
  getTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ) {
    return this.transferService.getTransferDetails(context, transferId);
  }

  @Patch('transfers/:transferId')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_CREATE)
  @ApiOperation({ summary: 'Edit a DRAFT stock transfer' })
  updateTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body() dto: UpdateTransferDto,
  ) {
    return this.transferService.updateDraftTransfer(context, transferId, dto);
  }

  @Post('transfers/:transferId/submit')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_CREATE)
  @ApiOperation({ summary: 'Submit a DRAFT transfer for approval' })
  submitTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ) {
    return this.transferService.submitTransfer(context, transferId);
  }

  @Post('transfers/:transferId/approve')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_APPROVE)
  @ApiOperation({ summary: 'Approve a submitted stock transfer' })
  approveTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ) {
    return this.transferService.approveTransfer(context, transferId);
  }

  @Post('transfers/:transferId/dispatch')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_DISPATCH)
  @ApiOperation({
    summary:
      'Dispatch an approved transfer and deduct source branch stock atomically',
  })
  dispatchTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
  ) {
    return this.transferService.dispatchTransfer(context, transferId);
  }

  @Post('transfers/:transferId/receive')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_RECEIVE)
  @ApiOperation({
    summary:
      'Receive dispatched transfer at destination branch (supports partial receipts & shortages)',
  })
  receiveTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body() dto: ReceiveTransferDto,
  ) {
    return this.transferService.receiveTransfer(context, transferId, dto);
  }

  @Post('transfers/:transferId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_APPROVE)
  @ApiOperation({ summary: 'Cancel a transfer prior to dispatch' })
  cancelTransfer(
    @TenantContext() context: FullTenantContext,
    @Param('transferId', ParseUUIDPipe) transferId: string,
    @Body() dto: CancelTransferDto,
  ) {
    return this.transferService.cancelTransfer(context, transferId, dto);
  }

  @Get(':variantId')
  @RequirePermissions(OPTICA_PERMISSIONS.INVENTORY_READ)
  @ApiOperation({
    summary: 'Get variant stock levels, batches, and branch pricing',
  })
  getVariantInventory(
    @TenantContext() context: FullTenantContext,
    @Param('variantId', ParseUUIDPipe) variantId: string,
  ) {
    return this.inventoryService.getVariantInventory(context, variantId);
  }
}
