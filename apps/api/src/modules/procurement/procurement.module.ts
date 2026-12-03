import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { InventoryModule } from '../inventory/inventory.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { GrnController } from './grn.controller';
import { GrnService } from './grn.service';
import { PurchaseOrderApprovalService } from './purchase-order-approval.service';
import { PurchaseOrdersController } from './purchase-orders.controller';
import { PurchaseOrdersService } from './purchase-orders.service';
import { PurchaseReturnsController } from './purchase-returns.controller';
import { PurchaseReturnsService } from './purchase-returns.service';
import { SupplierInvoicesController } from './supplier-invoices.controller';
import { SupplierInvoicesService } from './supplier-invoices.service';

@Module({
  imports: [CatalogModule, InventoryModule, SuppliersModule],
  controllers: [
    PurchaseOrdersController,
    GrnController,
    PurchaseReturnsController,
    SupplierInvoicesController,
  ],
  providers: [
    PurchaseOrdersService,
    PurchaseOrderApprovalService,
    GrnService,
    PurchaseReturnsService,
    SupplierInvoicesService,
  ],
  exports: [
    PurchaseOrdersService,
    PurchaseOrderApprovalService,
    GrnService,
    PurchaseReturnsService,
    SupplierInvoicesService,
  ],
})
export class ProcurementModule {}
