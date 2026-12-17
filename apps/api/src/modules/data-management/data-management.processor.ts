import { Injectable } from '@nestjs/common';
import { Job } from 'bullmq';
import { BaseQueueProcessor } from '../../infrastructure/queue/processors/base-queue.processor';
import { QueueConfigService } from '../../infrastructure/queue/queue.config';
import { QueueConnectionService } from '../../infrastructure/queue/queue.connection';
import { QUEUE_NAMES } from '../../infrastructure/queue/queue.constants';
import { PermanentJobError } from '../../infrastructure/queue/queue.errors';
import { QueueRegistryService } from '../../infrastructure/queue/queue-registry.service';

export const DATA_MANAGEMENT_IMPORT_JOB = 'data-management-import';
export const DATA_MANAGEMENT_EXPORT_JOB = 'data-management-export';

export interface DataManagementJobPayload {
  jobId: string;
  organizationId: string;
}

@Injectable()
export class DataManagementProcessor extends BaseQueueProcessor<
  DataManagementJobPayload,
  unknown
> {
  constructor(
    queueConfig: QueueConfigService,
    connectionService: QueueConnectionService,
    registryService: QueueRegistryService,
  ) {
    super(
      QUEUE_NAMES.REPORT_GENERATION,
      queueConfig,
      connectionService,
      registryService,
    );
  }

  protected processJob(
    job: Job<DataManagementJobPayload, unknown>,
  ): Promise<unknown> {
    if (
      job.name === DATA_MANAGEMENT_IMPORT_JOB ||
      job.name === DATA_MANAGEMENT_EXPORT_JOB
    ) {
      return Promise.resolve({
        acknowledged: true,
        jobId: job.data.jobId,
        name: job.name,
      });
    }
    throw new PermanentJobError(
      `Unsupported job name for DataManagementProcessor: ${job.name}`,
      'UNSUPPORTED_JOB_NAME',
    );
  }
}
