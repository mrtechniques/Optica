import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import {
  QUEUE_NAMES,
  RETRY_PROFILES,
} from '../../../infrastructure/queue/queue.constants';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { StorageConfigService } from '../storage/storage-config.service';
import {
  DOCUMENT_PURGE_JOB,
  DOCUMENT_PURGE_SCHEDULER_ID,
} from './document-purge.types';

@Injectable()
export class DocumentPurgeScheduler implements OnModuleInit {
  private readonly logger = new Logger(DocumentPurgeScheduler.name);

  constructor(
    private readonly queueConfig: QueueConfigService,
    private readonly queueRegistry: QueueRegistryService,
    private readonly storageConfig: StorageConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.registerIfEnabled();
  }

  async registerIfEnabled(): Promise<boolean> {
    if (
      !this.storageConfig.isPurgeExecutionEnabled() ||
      !this.storageConfig.isPurgeSchedulerEnabled() ||
      !this.queueConfig.isQueueEnabled()
    ) {
      this.logger.log(
        'Document permanent purge recurring scheduler is disabled by configuration',
      );
      return false;
    }

    const intervalMin = this.storageConfig.getPurgeIntervalMinutes();
    try {
      await this.queueRegistry.upsertScheduler({
        queueName: QUEUE_NAMES.DOCUMENT_OPERATIONS,
        schedulerId: DOCUMENT_PURGE_SCHEDULER_ID,
        jobName: DOCUMENT_PURGE_JOB,
        everyMs: intervalMin * 60_000,
        retryProfile: RETRY_PROFILES.STORAGE_OUTAGE,
      });
      this.logger.log(
        `Registered recurring document purge scheduler (every=${intervalMin}m)`,
      );
      return true;
    } catch {
      this.logger.warn(
        'Failed to register document purge scheduler because Redis queue backend is unavailable',
      );
      return false;
    }
  }
}
