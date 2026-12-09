import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit/audit.module';
import { DocumentStorageModule } from './storage/storage.module';
import { DocumentUploadService } from './upload/document-upload.service';
import { DocumentsUploadController } from './upload/documents-upload.controller';
import { StorageQuotaService } from './upload/storage-quota.service';
import { StorageReconciliationService } from './upload/storage-reconciliation.service';
import { UploadCleanupService } from './upload/upload-cleanup.service';
import { UploadSessionService } from './upload/upload-session.service';
import { FileSignatureInspector } from './validation/file-signature.inspector';
import { FileValidationService } from './validation/file-validation.service';

@Module({
  imports: [DocumentStorageModule, AuditModule],
  controllers: [DocumentsUploadController],
  providers: [
    FileSignatureInspector,
    FileValidationService,
    StorageQuotaService,
    UploadSessionService,
    DocumentUploadService,
    UploadCleanupService,
    StorageReconciliationService,
  ],
  exports: [
    DocumentStorageModule,
    FileValidationService,
    StorageQuotaService,
    UploadSessionService,
    DocumentUploadService,
    UploadCleanupService,
    StorageReconciliationService,
  ],
})
export class DocumentsModule {}
