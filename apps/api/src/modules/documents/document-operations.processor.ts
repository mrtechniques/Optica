import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { BaseQueueProcessor } from '../../infrastructure/queue/processors/base-queue.processor';
import { QueueConfigService } from '../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../infrastructure/queue/queue-registry.service';
import { UploadCleanupProcessor } from './cleanup/upload-cleanup.processor';
import {
  DOCUMENT_UPLOAD_CLEANUP_JOB,
  UploadCleanupBatchSummary,
  UploadCleanupJobPayload,
} from './cleanup/upload-cleanup.types';
import { ReconciliationProcessor } from './reconciliation/reconciliation.processor';
import {
  DOCUMENT_STORAGE_RECONCILIATION_JOB,
  ReconciliationRunOptions,
} from './reconciliation/reconciliation.types';

export type DocumentOperationsJobPayload =
  UploadCleanupJobPayload | ReconciliationRunOptions;

/**
 * Single router worker for QUEUE_NAMES.DOCUMENT_OPERATIONS.
 * Dispatches jobs by job.name so no competing Worker instances reject
 * each other's job types on the shared queue.
 */
@Injectable()
export class DocumentOperationsProcessor extends BaseQueueProcessor<
  DocumentOperationsJobPayload,
  unknown
> {
  constructor(
    queueConfig: QueueConfigService,
    connectionService: QueueConnectionService,
    registryService: QueueRegistryService,
    private readonly uploadCleanupHandler: UploadCleanupProcessor,
    private readonly reconciliationHandler: ReconciliationProcessor,
  ) {
    super(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
      queueConfig,
      connectionService,
      registryService,
    );
  }

  protected async processJob(
    job: Job<DocumentOperationsJobPayload, unknown>,
    signal: AbortSignal,
  ): Promise<unknown> {
    switch (job.name) {
      case DOCUMENT_UPLOAD_CLEANUP_JOB:
        return this.uploadCleanupHandler.handleJob(
          job as Job<UploadCleanupJobPayload, UploadCleanupBatchSummary>,
          signal,
        );
      case DOCUMENT_STORAGE_RECONCILIATION_JOB:
        return this.reconciliationHandler.handleJob(
          job as Job<ReconciliationRunOptions, unknown>,
          signal,
        );
      default:
        throw new PermanentJobError(
          `Unsupported job name for DocumentOperationsProcessor: ${job.name}`,
          'UNSUPPORTED_JOB_NAME',
        );
    }
  }
}
