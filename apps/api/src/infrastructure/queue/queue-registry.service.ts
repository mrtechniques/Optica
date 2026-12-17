import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue } from 'bullmq';
import {
  ALLOWED_QUEUE_NAMES,
  QUEUE_NAMES,
  QueueName,
  RETRY_PROFILES,
} from './queue.constants';
import { QueueConfigService } from './queue.config';
import { QueueConnectionService } from './queue.connection';
import { InvalidQueueNameError, QueueUnavailableError } from './queue.errors';
import type {
  EnqueuedJobResult,
  EnqueueJobOptions,
  JobSchedulerRegistrationSpec,
  RedactedFailedJobSummary,
} from './queue.types';

export type QueueJobState =
  | 'active'
  | 'waiting'
  | 'delayed'
  | 'prioritized'
  | 'waiting-children'
  | 'completed'
  | 'failed'
  | 'unknown'
  | 'NOT_FOUND'
  | 'QUEUE_UNAVAILABLE';

@Injectable()
export class QueueRegistryService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueRegistryService.name);
  private readonly queues = new Map<QueueName, Queue>();
  private readonly lastCompletedAt = new Map<QueueName, string>();

  constructor(
    private readonly queueConfig: QueueConfigService,
    private readonly connectionService: QueueConnectionService,
  ) {
    if (this.queueConfig.isQueueEnabled()) {
      this.initializeQueues();
    }
  }

  private initializeQueues(): void {
    const connection = this.connectionService.getBullMqConnectionOptions();
    const prefix = this.queueConfig.getKeyPrefix();

    for (const queueName of Object.values(QUEUE_NAMES)) {
      const queue = new Queue(queueName, {
        connection,
        prefix,
        defaultJobOptions: this.queueConfig.buildBullMqJobOptions(
          RETRY_PROFILES.TRANSIENT_INFRA,
        ),
      });
      queue.on('error', () => {
        this.logger.warn(`Queue error on ${queueName}`);
      });
      this.queues.set(queueName, queue);
    }
  }

  assertValidQueueName(queueName: string): QueueName {
    if (!ALLOWED_QUEUE_NAMES.has(queueName)) {
      throw new InvalidQueueNameError(queueName);
    }
    return queueName as QueueName;
  }

  getRegisteredQueueNames(): QueueName[] {
    return Array.from(this.queues.keys());
  }

  getQueue(queueName: QueueName): Queue | undefined {
    return this.queues.get(queueName);
  }

  recordJobCompleted(queueName: QueueName): void {
    this.lastCompletedAt.set(queueName, new Date().toISOString());
  }

  getLastSuccessfulProcessingAt(queueName: QueueName): string | null {
    return this.lastCompletedAt.get(queueName) ?? null;
  }

  async enqueueJob<TData extends Record<string, unknown>>(
    queueNameInput: QueueName,
    jobName: string,
    data: TData,
    options?: EnqueueJobOptions,
  ): Promise<EnqueuedJobResult> {
    const queueName = this.assertValidQueueName(queueNameInput);
    await this.connectionService.assertAvailable();

    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new QueueUnavailableError(
        `Queue ${queueName} is not registered in this runtime`,
      );
    }

    const jobOptions = this.queueConfig.buildBullMqJobOptions(
      options?.retryProfile ?? RETRY_PROFILES.TRANSIENT_INFRA,
      {
        jobId: options?.jobId,
        delayMs: options?.delayMs,
        priority: options?.priority,
      },
    );

    const job = await queue.add(jobName, data, jobOptions);
    this.logger.log(
      `Enqueued job ${jobName} on ${queueName} (jobId=${job.id ?? 'unknown'})`,
    );

    return {
      queueName,
      jobId: String(job.id ?? ''),
      jobName,
    };
  }

  async upsertScheduler(spec: JobSchedulerRegistrationSpec): Promise<void> {
    const queueName = this.assertValidQueueName(spec.queueName);
    await this.connectionService.assertAvailable();

    const queue = this.queues.get(queueName);
    if (!queue) {
      throw new QueueUnavailableError(
        `Queue ${queueName} is not registered for scheduling`,
      );
    }

    await queue.upsertJobScheduler(
      spec.schedulerId,
      {
        ...(spec.everyMs ? { every: spec.everyMs } : {}),
        ...(spec.pattern ? { pattern: spec.pattern } : {}),
        ...(spec.tz ? { tz: spec.tz } : {}),
      },
      {
        name: spec.jobName,
        data: {},
        opts: this.queueConfig.buildBullMqJobOptions(
          spec.retryProfile ?? RETRY_PROFILES.TRANSIENT_INFRA,
        ),
      },
    );
  }

  async removeScheduler(
    queueNameInput: QueueName,
    schedulerId: string,
  ): Promise<boolean> {
    const queueName = this.assertValidQueueName(queueNameInput);
    await this.connectionService.assertAvailable();
    const queue = this.queues.get(queueName);
    if (!queue) return false;
    return queue.removeJobScheduler(schedulerId);
  }

  async getFailedJobs(
    queueNameInput: QueueName,
    page = 1,
    limit = 20,
  ): Promise<{ items: RedactedFailedJobSummary[]; total: number }> {
    const queueName = this.assertValidQueueName(queueNameInput);
    await this.connectionService.assertAvailable();
    const queue = this.queues.get(queueName);
    if (!queue) {
      return { items: [], total: 0 };
    }

    const safePage = Math.max(1, page);
    const safeLimit = Math.min(50, Math.max(1, limit));
    const start = (safePage - 1) * safeLimit;
    const end = start + safeLimit - 1;

    const [jobs, total] = await Promise.all([
      queue.getFailed(start, end),
      queue.getFailedCount(),
    ]);

    return {
      total,
      items: jobs.map((job) => ({
        queueName,
        jobId: String(job.id ?? ''),
        jobName: job.name,
        attemptsMade: job.attemptsMade,
        failedReason: (job.failedReason ?? 'Unknown error').slice(0, 240),
        timestamp: job.timestamp ? new Date(job.timestamp).toISOString() : null,
        finishedOn: job.finishedOn
          ? new Date(job.finishedOn).toISOString()
          : null,
      })),
    };
  }

  async getJobState(
    queueNameInput: QueueName,
    jobId: string,
  ): Promise<QueueJobState> {
    const queueName = this.assertValidQueueName(queueNameInput);
    if (!this.queueConfig.isQueueEnabled()) {
      return 'QUEUE_UNAVAILABLE';
    }
    const queue = this.queues.get(queueName);
    if (!queue) {
      return 'QUEUE_UNAVAILABLE';
    }
    try {
      await this.connectionService.assertAvailable();
      const job = await queue.getJob(jobId);
      if (!job) {
        return 'NOT_FOUND';
      }
      return await job.getState();
    } catch {
      return 'QUEUE_UNAVAILABLE';
    }
  }

  async removeFinishedJob(
    queueNameInput: QueueName,
    jobId: string,
    allowedStates: readonly string[],
  ): Promise<boolean> {
    const queueName = this.assertValidQueueName(queueNameInput);
    const queue = this.queues.get(queueName);
    if (!queue) {
      return false;
    }
    try {
      await this.connectionService.assertAvailable();
      const job = await queue.getJob(jobId);
      if (!job) {
        return false;
      }
      const state = await job.getState();
      if (!allowedStates.includes(state)) {
        return false;
      }
      await job.remove();
      return true;
    } catch {
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.allSettled(
          Array.from(this.queues.values()).map((q) => q.close()),
        ),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, 1_000);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
      this.queues.clear();
    }
  }
}
