import { Module } from '@nestjs/common';
import { AuditModule } from '../../core/audit/audit.module';
import { DocumentAccessService } from './access/document-access.service';
import { DocumentAuditService } from './audit/document-audit.service';
import { DocumentOperationsProcessor } from './document-operations.processor';
import { DocumentsController } from './documents.controller';
import { DocumentLifecycleService } from './lifecycle/document-lifecycle.service';
import { DocumentRetrievalService } from './retrieval/document-retrieval.service';
import { DocumentStorageModule } from './storage/storage.module';
import { PlatformModule } from '../platform/platform.module';
import { UploadCleanupAuditService } from './cleanup/upload-cleanup.audit.service';
import { UploadCleanupClaimService } from './cleanup/upload-cleanup-claim.service';
import { UploadCleanupController } from './cleanup/upload-cleanup.controller';
import { UploadCleanupOrchestratorService } from './cleanup/upload-cleanup-orchestrator.service';
import { UploadCleanupProcessor } from './cleanup/upload-cleanup.processor';
import { UploadCleanupRecoveryService } from './cleanup/upload-cleanup-recovery.service';
import { UploadCleanupScheduler } from './cleanup/upload-cleanup.scheduler';
import { PlatformQuotaCorrectionController } from './reconciliation/platform-quota-correction.controller';
import { PlatformReconciliationController } from './reconciliation/platform-reconciliation.controller';
import { QuotaCorrectionService } from './reconciliation/quota-correction.service';
import { ReconciliationController } from './reconciliation/reconciliation.controller';
import { ReconciliationEngineService } from './reconciliation/reconciliation-engine.service';
import { ReconciliationProcessor } from './reconciliation/reconciliation.processor';
import { ReconciliationQuotaService } from './reconciliation/reconciliation-quota.service';
import { ReconciliationReportService } from './reconciliation/reconciliation-report.service';
import { ReconciliationScheduler } from './reconciliation/reconciliation.scheduler';
import { ClamavScannerAdapter } from './scanning/clamav-scanner.adapter';
import { MalwareScanProcessor } from './scanning/malware-scan.processor';
import { MalwareScanService } from './scanning/malware-scan.service';
import { PlatformScanBackfillController } from './scanning/platform-scan-backfill.controller';
import { ScanBackfillService } from './scanning/scan-backfill.service';
import { LegalHoldController } from './legal-hold/legal-hold.controller';
import { LegalHoldService } from './legal-hold/legal-hold.service';
import { PurgeEligibilityService } from './purge/purge-eligibility.service';
import { PurgeRequestController } from './purge/purge-request.controller';
import { PurgeRequestService } from './purge/purge-request.service';
import { PurgeTaskService } from './purge/purge-task.service';
import { DocumentPurgeProcessor } from './purge/document-purge.processor';
import { DocumentPurgeScheduler } from './purge/document-purge.scheduler';
import { PlatformRetentionController } from './retention/platform-retention.controller';
import { RetentionController } from './retention/retention.controller';
import { RetentionLinkGuardService } from './retention/retention-link-guard.service';
import { RetentionPolicyService } from './retention/retention-policy.service';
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
  imports: [DocumentStorageModule, AuditModule, PlatformModule],
  controllers: [
    DocumentsUploadController,
    ReconciliationController,
    PurgeRequestController,
    DocumentsController,
    UploadCleanupController,
    PlatformReconciliationController,
    PlatformQuotaCorrectionController,
    PlatformScanBackfillController,
    RetentionController,
    PlatformRetentionController,
    LegalHoldController,
  ],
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
    UploadCleanupAuditService,
    UploadCleanupClaimService,
    UploadCleanupRecoveryService,
    UploadCleanupOrchestratorService,
    UploadCleanupProcessor,
    UploadCleanupScheduler,
    UploadCleanupService,
    StorageReconciliationService,
    ReconciliationQuotaService,
    ReconciliationReportService,
    ReconciliationEngineService,
    QuotaCorrectionService,
    ReconciliationProcessor,
    ReconciliationScheduler,
    ClamavScannerAdapter,
    MalwareScanService,
    MalwareScanProcessor,
    ScanBackfillService,
    RetentionLinkGuardService,
    RetentionPolicyService,
    LegalHoldService,
    PurgeEligibilityService,
    PurgeRequestService,
    PurgeTaskService,
    DocumentPurgeProcessor,
    DocumentPurgeScheduler,
    DocumentOperationsProcessor,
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
    UploadCleanupOrchestratorService,
    UploadCleanupClaimService,
    UploadCleanupRecoveryService,
    UploadCleanupService,
    StorageReconciliationService,
    ReconciliationQuotaService,
    ReconciliationReportService,
    ReconciliationEngineService,
    QuotaCorrectionService,
    ClamavScannerAdapter,
    MalwareScanService,
    ScanBackfillService,
    RetentionLinkGuardService,
    RetentionPolicyService,
    LegalHoldService,
    PurgeEligibilityService,
    PurgeRequestService,
    PurgeTaskService,
  ],
})
export class DocumentsModule {}
