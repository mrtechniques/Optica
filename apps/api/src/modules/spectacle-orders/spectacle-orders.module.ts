import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { LaboratoriesController } from './laboratories.controller';
import { LaboratoriesService } from './laboratories.service';
import { LaboratoryOrdersController } from './laboratory-orders.controller';
import { LaboratoryOrdersService } from './laboratory-orders.service';
import { OrderFulfillmentController } from './order-fulfillment.controller';
import { OrderFulfillmentService } from './order-fulfillment.service';
import { OrderNumberService } from './order-number.service';
import { SpectacleOrdersController } from './spectacle-orders.controller';
import { SpectacleOrdersService } from './spectacle-orders.service';

@Module({
  imports: [InventoryModule],
  controllers: [
    SpectacleOrdersController,
    OrderFulfillmentController,
    LaboratoriesController,
    LaboratoryOrdersController,
  ],
  providers: [
    OrderNumberService,
    SpectacleOrdersService,
    OrderFulfillmentService,
    LaboratoriesService,
    LaboratoryOrdersService,
  ],
  exports: [
    OrderNumberService,
    SpectacleOrdersService,
    OrderFulfillmentService,
    LaboratoriesService,
    LaboratoryOrdersService,
  ],
})
export class SpectacleOrdersModule {}
