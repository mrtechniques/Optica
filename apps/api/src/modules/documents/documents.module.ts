import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit/audit.module';
import { DocumentAccessService } from './access/document-access.service';
import { DocumentAuditService } from './audit/document-audit.service';
import { DocumentsController } from './documents.controller';
import { DocumentLifecycleService } from './lifecycle/document-lifecycle.service';
import { DocumentRetrievalService } from './retrieval/document-retrieval.service';
import { DocumentStorageModule } from './storage/storage.module';
import { DocumentVersionService } from './versioning/document-version.service';
import { DocumentUploadService } from './upload/document-upload.service';
import { DocumentsUploadController } from './upload/documents-upload.controller';
import { StorageQuotaService } from './upload/storage-quota.service';
import { StorageReconciliationService } from './upload/storage-reconciliation.service';
import { UploadCleanupService } from './upload/upload-cleanup.service';
import { UploadSessionService } from './upload/upload-session.service';
import { FileSignatureInspector } from './validation/file-signature.inspector';
import { FileValidationService } from './validation/file-validation.service';
import { OoxmlValidationSemaphore } from './validation/ooxml-validation-semaphore';

@Module({
  imports: [DocumentStorageModule, AuditModule],
  controllers: [DocumentsUploadController, DocumentsController],
  providers: [
    DocumentAuditService,
    DocumentAccessService,
    DocumentRetrievalService,
    DocumentVersionService,
    DocumentLifecycleService,
    FileSignatureInspector,
    FileValidationService,
    OoxmlValidationSemaphore,
    StorageQuotaService,
    UploadSessionService,
    DocumentUploadService,
    UploadCleanupService,
    StorageReconciliationService,
  ],
  exports: [
    DocumentStorageModule,
    DocumentAuditService,
    DocumentAccessService,
    DocumentRetrievalService,
    DocumentVersionService,
    DocumentLifecycleService,
    FileValidationService,
    OoxmlValidationSemaphore,
    StorageQuotaService,
    UploadSessionService,
    DocumentUploadService,
    UploadCleanupService,
    StorageReconciliationService,
  ],
})
export class DocumentsModule {}
