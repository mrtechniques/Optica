import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module';
import { SupplierAddressesService } from './supplier-addresses.service';
import { SupplierContactsService } from './supplier-contacts.service';
import { SupplierProductsService } from './supplier-products.service';
import { SuppliersController } from './suppliers.controller';
import { SuppliersService } from './suppliers.service';

@Module({
  imports: [CatalogModule],
  controllers: [SuppliersController],
  providers: [
    SuppliersService,
    SupplierContactsService,
    SupplierAddressesService,
    SupplierProductsService,
  ],
  exports: [
    SuppliersService,
    SupplierContactsService,
    SupplierAddressesService,
    SupplierProductsService,
  ],
})
export class SuppliersModule {}
