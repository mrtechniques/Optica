import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { PermanentJobError } from '../../../infrastructure/queue/queue.errors';
import { ReconciliationEngineService } from './reconciliation-engine.service';
import {
  DOCUMENT_STORAGE_RECONCILIATION_JOB,
  ReconciliationRunOptions,
} from './reconciliation.types';

/**
 * Domain job handler for `document-storage-reconciliation`.
 * Executed by the single `DocumentOperationsProcessor` router worker on `QUEUE_NAMES.DOCUMENT_OPERATIONS`.
 */
@Injectable()
export class ReconciliationProcessor {
  constructor(private readonly engine: ReconciliationEngineService) {}

  async handleJob(
    job: Job<ReconciliationRunOptions, unknown>,
    signal: AbortSignal,
  ): Promise<unknown> {
    if (job.name !== DOCUMENT_STORAGE_RECONCILIATION_JOB) {
      throw new PermanentJobError(
        `Unsupported job name for ReconciliationProcessor: ${job.name}`,
        'UNSUPPORTED_JOB_NAME',
      );
    }

    if (!this.engine.isEnabled()) {
      throw new PermanentJobError(
        'Storage reconciliation feature flag is disabled',
        'RECONCILIATION_DISABLED',
      );
    }

    if (!job.data?.organizationId) {
      throw new PermanentJobError(
        'organizationId is required for storage reconciliation job',
        'INVALID_RECONCILIATION_PAYLOAD',
      );
    }

    return this.engine.runOrganizationReconciliation({
      ...job.data,
      dryRun: true,
      jobId: String(job.id ?? ''),
      signal,
    });
  }
}
