import { Module } from '@nestjs/common';
import { CustomerActivityService } from './customer-activity.service';
import { CustomerDuplicateService } from './customer-duplicate.service';
import { CustomerExportService } from './customer-export.service';
import { CustomerFamilyService } from './customer-family.service';
import { CustomerImportService } from './customer-import.service';
import { CustomerMergeService } from './customer-merge.service';
import { CustomerNumberService } from './customer-number.service';
import { CustomerSearchService } from './customer-search.service';
import { CustomersController } from './customers.controller';
import { CustomersService } from './customers.service';

@Module({
  controllers: [CustomersController],
  providers: [
    CustomerNumberService,
    CustomerDuplicateService,
    CustomerSearchService,
    CustomerActivityService,
    CustomerFamilyService,
    CustomerImportService,
    CustomerExportService,
    CustomerMergeService,
    CustomersService,
  ],
  exports: [
    CustomersService,
    CustomerSearchService,
    CustomerDuplicateService,
    CustomerActivityService,
    CustomerFamilyService,
    CustomerNumberService,
  ],
})
export class CustomersModule {}
