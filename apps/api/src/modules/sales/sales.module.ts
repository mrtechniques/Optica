import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { CreditManagementService } from './credit-management.service';
import { InvoicesController } from './invoices.controller';
import { InvoicesService } from './invoices.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { QuotationsController } from './quotations.controller';
import { QuotationsService } from './quotations.service';
import { SalesNumberService } from './sales-number.service';
import { SalesPricingService } from './sales-pricing.service';
import { SalesReturnsController } from './sales-returns.controller';
import { SalesReturnsService } from './sales-returns.service';
import { SalesController } from './sales.controller';
import { SalesService } from './sales.service';
import { TaxCalculationService } from './tax-calculation.service';

@Module({
  imports: [InventoryModule],
  controllers: [
    QuotationsController,
    InvoicesController,
    PaymentsController,
    SalesReturnsController,
    SalesController,
  ],
  providers: [
    TaxCalculationService,
    SalesNumberService,
    SalesPricingService,
    QuotationsService,
    InvoicesService,
    PaymentsService,
    CreditManagementService,
    SalesReturnsService,
    SalesService,
  ],
  exports: [
    TaxCalculationService,
    SalesNumberService,
    SalesPricingService,
    QuotationsService,
    InvoicesService,
    PaymentsService,
    CreditManagementService,
    SalesReturnsService,
    SalesService,
  ],
})
export class SalesModule {}
