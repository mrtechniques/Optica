import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { PermanentJobError } from '../../../infrastructure/queue/queue.errors';
import { UploadCleanupOrchestratorService } from './upload-cleanup-orchestrator.service';
import {
  DOCUMENT_UPLOAD_CLEANUP_JOB,
  UploadCleanupBatchSummary,
  UploadCleanupJobPayload,
} from './upload-cleanup.types';

/**
 * Domain job handler for `document-upload-cleanup`.
 * Executed by the single `DocumentOperationsProcessor` router worker on `QUEUE_NAMES.DOCUMENT_OPERATIONS`.
 */
@Injectable()
export class UploadCleanupProcessor {
  constructor(
    private readonly orchestrator: UploadCleanupOrchestratorService,
  ) {}

  async handleJob(
    job: Job<UploadCleanupJobPayload, UploadCleanupBatchSummary>,
    signal: AbortSignal,
  ): Promise<UploadCleanupBatchSummary> {
    if (job.name !== DOCUMENT_UPLOAD_CLEANUP_JOB) {
      throw new PermanentJobError(
        `Unsupported job name for UploadCleanupProcessor: ${job.name}`,
        'UNSUPPORTED_JOB_NAME',
      );
    }

    if (signal.aborted) {
      throw new Error('Upload cleanup job aborted before execution');
    }

    if (!this.orchestrator.isCleanupEnabled()) {
      throw new PermanentJobError(
        'Upload cleanup feature flag is disabled',
        'UPLOAD_CLEANUP_DISABLED',
      );
    }

    const data = job.data ?? {};
    if (
      data.batchSize !== undefined &&
      (!Number.isInteger(data.batchSize) ||
        data.batchSize < 1 ||
        data.batchSize > 500)
    ) {
      throw new PermanentJobError(
        'Invalid batchSize in upload cleanup job payload',
        'INVALID_CLEANUP_PAYLOAD',
      );
    }

    return this.orchestrator.executeCleanupBatch({
      ...data,
      jobId: String(job.id ?? ''),
    });
  }
}
