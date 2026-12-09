import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { BaseQueueProcessor } from '../../../infrastructure/queue/processors/base-queue.processor';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { UploadCleanupOrchestratorService } from './upload-cleanup-orchestrator.service';
import {
  DOCUMENT_UPLOAD_CLEANUP_JOB,
  UploadCleanupBatchSummary,
  UploadCleanupJobPayload,
} from './upload-cleanup.types';

@Injectable()
export class UploadCleanupProcessor extends BaseQueueProcessor<
  UploadCleanupJobPayload,
  UploadCleanupBatchSummary
> {
  constructor(
    queueConfig: QueueConfigService,
    connectionService: QueueConnectionService,
    registryService: QueueRegistryService,
    private readonly orchestrator: UploadCleanupOrchestratorService,
  ) {
    super(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
      queueConfig,
      connectionService,
      registryService,
    );
  }

  protected async processJob(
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
