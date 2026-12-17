import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { StorageConfigService } from '../storage/storage-config.service';
import { DocumentPurgeJobPayload } from './document-purge.types';
import {
  PurgeExecutionBatchResult,
  PurgeTaskService,
} from './purge-task.service';

@Injectable()
export class DocumentPurgeProcessor {
  constructor(
    private readonly purgeTaskService: PurgeTaskService,
    private readonly storageConfig: StorageConfigService,
  ) {}

  async handleJob(
    job: Job<DocumentPurgeJobPayload, PurgeExecutionBatchResult>,
    signal: AbortSignal,
  ): Promise<PurgeExecutionBatchResult> {
    if (!this.storageConfig.isPurgeExecutionEnabled()) {
      return {
        executed: false,
        disabledReason: 'DOCUMENT_PURGE_EXECUTION_ENABLED is false',
        claimedCount: 0,
        completedCount: 0,
        blockedCount: 0,
        retryableCount: 0,
        uncertainCount: 0,
      };
    }

    const workerId = `bullmq-purge-${job.id ?? 'unknown'}-${process.pid}`;
    if (job.data?.taskId) {
      const claimed = await this.purgeTaskService.claimTaskById(
        job.data.taskId,
        workerId,
      );
      if (!claimed) {
        return {
          executed: true,
          claimedCount: 0,
          completedCount: 0,
          blockedCount: 0,
          retryableCount: 0,
          uncertainCount: 0,
        };
      }
      const outcome = await this.purgeTaskService.executeClaimedTask(
        claimed.id,
        claimed.claimToken,
        signal,
      );
      return {
        executed: true,
        claimedCount: 1,
        completedCount: outcome === 'COMPLETED' ? 1 : 0,
        blockedCount: outcome === 'BLOCKED' ? 1 : 0,
        retryableCount: outcome === 'FAILED_RETRYABLE' ? 1 : 0,
        uncertainCount: outcome === 'UNCERTAIN_STORAGE' ? 1 : 0,
      };
    }

    return this.purgeTaskService.runBatch({
      batchSize: job.data?.batchSize ?? 10,
      workerId,
      signal,
    });
  }
}
