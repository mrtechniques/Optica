import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Job, Worker } from 'bullmq';
import type { QueueName } from '../queue.constants';
import { QueueConfigService } from '../queue.config';
import { QueueConnectionService } from '../queue.connection';
import { QueueRegistryService } from '../queue-registry.service';
import {
  isPermanentJobError,
  runWithJobTimeout,
  wrapPermanentErrorIfNeeded,
} from '../queue-idempotency.util';

export abstract class BaseQueueProcessor<
  TData = Record<string, unknown>,
  TResult = unknown,
>
  implements OnModuleInit, OnModuleDestroy
{
  protected readonly logger: Logger;
  private worker: Worker<TData, TResult> | null = null;

  protected constructor(
    protected readonly queueName: QueueName,
    protected readonly queueConfig: QueueConfigService,
    protected readonly connectionService: QueueConnectionService,
    protected readonly registryService: QueueRegistryService,
  ) {
    this.logger = new Logger(`QueueProcessor:${queueName}`);
  }

  protected abstract processJob(
    job: Job<TData, TResult>,
    signal: AbortSignal,
  ): Promise<TResult>;

  onModuleInit(): void {
    if (!this.queueConfig.shouldRunWorkers()) {
      this.logger.log(
        `Worker disabled for ${this.queueName} (mode=${this.queueConfig.getWorkerMode()})`,
      );
      return;
    }

    this.worker = new Worker<TData, TResult>(
      this.queueName,
      async (job) => {
        const timeoutMs = this.queueConfig.getDefaultJobTimeoutMs();
        try {
          const result = await runWithJobTimeout(timeoutMs, (signal) =>
            this.processJob(job, signal),
          );
          this.registryService.recordJobCompleted(this.queueName);
          return result;
        } catch (err) {
          if (isPermanentJobError(err)) {
            throw wrapPermanentErrorIfNeeded(err);
          }
          throw err;
        }
      },
      {
        connection: this.connectionService.getBullMqConnectionOptions(),
        prefix: this.queueConfig.getKeyPrefix(),
        concurrency: this.queueConfig.getConcurrency(),
        lockDuration: 60_000,
        stalledInterval: 30_000,
        maxStalledCount: 2,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.warn(
        `Job failed on ${this.queueName} (jobId=${job?.id ?? 'unknown'}, name=${job?.name ?? 'unknown'}, attempt=${job?.attemptsMade ?? 0}): ${err.message}`,
      );
    });

    this.worker.on('stalled', (jobId) => {
      this.logger.warn(`Job stalled on ${this.queueName} (jobId=${jobId})`);
    });

    this.worker.on('error', (err) => {
      this.logger.warn(`Worker error on ${this.queueName}: ${err.message}`);
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (!this.worker) return;
    const worker = this.worker;
    this.worker = null;
    const force = !this.connectionService.isReady();
    const timeoutMs = force ? 500 : this.queueConfig.getShutdownGraceMs();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        worker.close(force),
        new Promise<void>((resolve) => {
          timer = setTimeout(resolve, timeoutMs);
        }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
}
