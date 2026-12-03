import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryBatchService } from './inventory-batch.service';
import { InventoryMovementService } from './inventory-movement.service';
import { InventoryController } from './inventory.controller';
import { InventoryService } from './inventory.service';
import { StockAdjustmentService } from './stock-adjustment.service';
import { StockTransferService } from './stock-transfer.service';

@Module({
  imports: [CatalogModule],
  controllers: [InventoryController],
  providers: [
    InventoryMovementService,
    InventoryService,
    StockAdjustmentService,
    StockTransferService,
    InventoryBatchService,
  ],
  exports: [
    InventoryMovementService,
    InventoryService,
    StockAdjustmentService,
    StockTransferService,
    InventoryBatchService,
  ],
})
export class InventoryModule {}
