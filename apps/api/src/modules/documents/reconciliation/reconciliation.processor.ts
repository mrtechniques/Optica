import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { BaseQueueProcessor } from '../../../infrastructure/queue/processors/base-queue.processor';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { ReconciliationEngineService } from './reconciliation-engine.service';
import {
  DOCUMENT_STORAGE_RECONCILIATION_JOB,
  ReconciliationRunOptions,
} from './reconciliation.types';

@Injectable()
export class ReconciliationProcessor extends BaseQueueProcessor<
  ReconciliationRunOptions,
  unknown
> {
  constructor(
    queueConfig: QueueConfigService,
    connectionService: QueueConnectionService,
    registryService: QueueRegistryService,
    private readonly engine: ReconciliationEngineService,
  ) {
    super(
      QUEUE_NAMES.DOCUMENT_OPERATIONS,
      queueConfig,
      connectionService,
      registryService,
    );
  }

  protected async processJob(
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
