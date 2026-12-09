import { Injectable } from '@nestjs/common';
import { QueueConfigService } from './queue.config';
import { QueueConnectionService } from './queue.connection';
import { QueueRegistryService } from './queue-registry.service';
import type { QueueHealthSummary, QueueMetricSummary } from './queue.types';

@Injectable()
export class QueueHealthService {
  constructor(
    private readonly queueConfig: QueueConfigService,
    private readonly connectionService: QueueConnectionService,
    private readonly registryService: QueueRegistryService,
  ) {}

  async getHealthSummary(): Promise<QueueHealthSummary> {
    const workerMode = this.queueConfig.getWorkerMode();
    const redisPing = await this.connectionService.ping();
    const registeredQueues = this.registryService.getRegisteredQueueNames();

    if (redisPing.status !== 'UP') {
      return {
        status: redisPing.status,
        workerMode,
        workersActive: false,
        redis: {
          configured: Boolean(this.queueConfig.getRedisUrl()),
          status: redisPing.status,
          latencyMs: redisPing.latencyMs,
          lastConnectedAt: redisPing.lastConnectedAt,
          lastErrorAt: redisPing.lastErrorAt,
        },
        registeredQueues,
        queues: [],
        checkedAt: new Date().toISOString(),
      };
    }

    const queues: QueueMetricSummary[] = [];
    for (const queueName of registeredQueues) {
      const queue = this.registryService.getQueue(queueName);
      if (!queue) continue;

      const [counts, isPaused] = await Promise.all([
        queue.getJobCounts('waiting', 'active', 'delayed', 'failed'),
        queue.isPaused(),
      ]);
      queues.push({
        queueName,
        waiting: counts.waiting ?? 0,
        active: counts.active ?? 0,
        delayed: counts.delayed ?? 0,
        failed: counts.failed ?? 0,
        paused: isPaused ? 1 : 0,
        stalled: 0,
        lastSuccessfulProcessingAt:
          this.registryService.getLastSuccessfulProcessingAt(queueName),
      });
    }

    return {
      status: 'UP',
      workerMode,
      workersActive: this.queueConfig.shouldRunWorkers(),
      redis: {
        configured: true,
        status: 'UP',
        latencyMs: redisPing.latencyMs,
        lastConnectedAt: redisPing.lastConnectedAt,
        lastErrorAt: redisPing.lastErrorAt,
      },
      registeredQueues,
      queues,
      checkedAt: new Date().toISOString(),
    };
  }
}
