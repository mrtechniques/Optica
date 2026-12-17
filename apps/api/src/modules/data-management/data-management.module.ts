import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit/audit.module';
import { CatalogModule } from '../catalog/catalog.module';
import { CustomersModule } from '../customers/customers.module';
import { DocumentStorageModule } from '../documents/storage/storage.module';
import { InventoryModule } from '../inventory/inventory.module';
import { DataManagementController } from './data-management.controller';
import { DataManagementProcessor } from './data-management.processor';
import { DataExportService } from './export/data-export.service';
import { DataImportService } from './import/data-import.service';
import { HistoricalMigrationService } from './migration/historical-migration.service';

@Module({
  imports: [
    AuditModule,
    DocumentStorageModule,
    CustomersModule,
    CatalogModule,
    InventoryModule,
  ],
  controllers: [DataManagementController],
  providers: [
    DataImportService,
    DataExportService,
    HistoricalMigrationService,
    DataManagementProcessor,
  ],
  exports: [DataImportService, DataExportService, HistoricalMigrationService],
})
export class DataManagementModule {}
