import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import {
  QUEUE_NAMES,
  RETRY_PROFILES,
} from '../../../infrastructure/queue/queue.constants';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { UploadCleanupOrchestratorService } from './upload-cleanup-orchestrator.service';
import {
  DOCUMENT_UPLOAD_CLEANUP_JOB,
  DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ID,
} from './upload-cleanup.types';

@Injectable()
export class UploadCleanupScheduler implements OnModuleInit {
  private readonly logger = new Logger(UploadCleanupScheduler.name);

  constructor(
    private readonly queueConfig: QueueConfigService,
    private readonly queueRegistry: QueueRegistryService,
    private readonly orchestrator: UploadCleanupOrchestratorService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.registerIfEnabled();
  }

  async registerIfEnabled(): Promise<boolean> {
    if (
      !this.orchestrator.isCleanupEnabled() ||
      !this.orchestrator.isSchedulerEnabled() ||
      !this.queueConfig.isQueueEnabled()
    ) {
      this.logger.log(
        'Upload cleanup recurring scheduler is disabled by configuration',
      );
      return false;
    }

    const everyMs = this.orchestrator.getIntervalMinutes() * 60_000;
    try {
      await this.queueRegistry.upsertScheduler({
        queueName: QUEUE_NAMES.DOCUMENT_OPERATIONS,
        schedulerId: DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ID,
        jobName: DOCUMENT_UPLOAD_CLEANUP_JOB,
        everyMs,
        retryProfile: RETRY_PROFILES.STORAGE_OUTAGE,
      });
      this.logger.log(
        `Registered recurring upload cleanup scheduler (every=${this.orchestrator.getIntervalMinutes()}m)`,
      );
      return true;
    } catch {
      this.logger.warn(
        'Failed to register upload cleanup scheduler because Redis queue backend is unavailable',
      );
      return false;
    }
  }
}
