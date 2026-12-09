import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { QueueConfigService } from '../../../infrastructure/queue/queue.config';
import {
  QUEUE_NAMES,
  RETRY_PROFILES,
} from '../../../infrastructure/queue/queue.constants';
import { QueueRegistryService } from '../../../infrastructure/queue/queue-registry.service';
import { ReconciliationEngineService } from './reconciliation-engine.service';
import {
  DOCUMENT_STORAGE_RECONCILIATION_JOB,
  DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ID,
} from './reconciliation.types';

@Injectable()
export class ReconciliationScheduler implements OnModuleInit {
  private readonly logger = new Logger(ReconciliationScheduler.name);

  constructor(
    private readonly queueConfig: QueueConfigService,
    private readonly queueRegistry: QueueRegistryService,
    private readonly engine: ReconciliationEngineService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.registerIfEnabled();
  }

  async registerIfEnabled(): Promise<boolean> {
    if (
      !this.engine.isEnabled() ||
      !this.engine.isSchedulerEnabled() ||
      !this.queueConfig.isQueueEnabled()
    ) {
      this.logger.log(
        'Storage reconciliation recurring scheduler is disabled by configuration',
      );
      return false;
    }

    const everyMs = this.engine.getIntervalMinutes() * 60_000;
    try {
      await this.queueRegistry.upsertScheduler({
        queueName: QUEUE_NAMES.DOCUMENT_OPERATIONS,
        schedulerId: DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ID,
        jobName: DOCUMENT_STORAGE_RECONCILIATION_JOB,
        everyMs,
        retryProfile: RETRY_PROFILES.STORAGE_OUTAGE,
      });
      this.logger.log(
        `Registered storage reconciliation scheduler (every=${this.engine.getIntervalMinutes()}m)`,
      );
      return true;
    } catch {
      this.logger.warn(
        'Failed to register storage reconciliation scheduler because Redis is unavailable',
      );
      return false;
    }
  }
}
