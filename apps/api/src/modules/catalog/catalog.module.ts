import { Module } from '@nestjs/common';
import { BrandsManufacturersService } from './brands-manufacturers.service';
import { BrandsController } from './brands.controller';
import { CatalogSequenceService } from './catalog-sequence.service';
import { ManufacturersController } from './manufacturers.controller';
import { ProductCategoriesController } from './product-categories.controller';
import { ProductCategoriesService } from './product-categories.service';
import { ProductImportExportService } from './product-import-export.service';
import { ProductsController } from './products.controller';
import { ProductsService } from './products.service';

@Module({
  controllers: [
    ProductCategoriesController,
    BrandsController,
    ManufacturersController,
    ProductsController,
  ],
  providers: [
    CatalogSequenceService,
    ProductCategoriesService,
    BrandsManufacturersService,
    ProductsService,
    ProductImportExportService,
  ],
  exports: [
    CatalogSequenceService,
    ProductCategoriesService,
    BrandsManufacturersService,
    ProductsService,
  ],
})
export class CatalogModule {}
