import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { JobsOptions } from 'bullmq';
import {
  QUEUE_WORKER_MODES,
  QueueWorkerMode,
  RETRY_PROFILES,
  RetryProfileName,
} from './queue.constants';
import type { RetryProfileConfig } from './queue.types';

export const RETRY_PROFILE_CONFIGS: Record<
  RetryProfileName,
  RetryProfileConfig
> = {
  [RETRY_PROFILES.TRANSIENT_INFRA]: {
    name: RETRY_PROFILES.TRANSIENT_INFRA,
    attempts: 5,
    initialDelayMs: 2_000,
    maxBackoffMs: 120_000,
    jitter: 0.2,
    removeOnCompleteCount: 200,
    removeOnFailCount: 1000,
  },
  [RETRY_PROFILES.RATE_LIMITED]: {
    name: RETRY_PROFILES.RATE_LIMITED,
    attempts: 8,
    initialDelayMs: 5_000,
    maxBackoffMs: 300_000,
    jitter: 0.3,
    removeOnCompleteCount: 200,
    removeOnFailCount: 1000,
  },
  [RETRY_PROFILES.PERMANENT_VALIDATION]: {
    name: RETRY_PROFILES.PERMANENT_VALIDATION,
    attempts: 1,
    initialDelayMs: 0,
    maxBackoffMs: 0,
    jitter: 0,
    removeOnCompleteCount: 100,
    removeOnFailCount: 1000,
  },
  [RETRY_PROFILES.DB_CONFLICT]: {
    name: RETRY_PROFILES.DB_CONFLICT,
    attempts: 4,
    initialDelayMs: 500,
    maxBackoffMs: 15_000,
    jitter: 0.25,
    removeOnCompleteCount: 200,
    removeOnFailCount: 1000,
  },
  [RETRY_PROFILES.STORAGE_OUTAGE]: {
    name: RETRY_PROFILES.STORAGE_OUTAGE,
    attempts: 6,
    initialDelayMs: 10_000,
    maxBackoffMs: 600_000,
    jitter: 0.2,
    removeOnCompleteCount: 200,
    removeOnFailCount: 2000,
  },
};

export function sanitizeRedisUrlForLogs(rawUrl?: string): string {
  if (!rawUrl) return 'unconfigured';
  try {
    const parsed = new URL(rawUrl);
    const port = parsed.port || '6379';
    return `${parsed.protocol}//${parsed.hostname}:${port}`;
  } catch {
    return 'invalid-redis-url';
  }
}

@Injectable()
export class QueueConfigService {
  constructor(private readonly configService: ConfigService) {}

  getRedisUrl(): string | undefined {
    const url = this.configService.get<string>('REDIS_URL');
    return url && url.trim().length > 0 ? url.trim() : undefined;
  }

  getWorkerMode(): QueueWorkerMode {
    const configured =
      this.configService.get<QueueWorkerMode>('QUEUE_WORKER_MODE');
    if (configured) return configured;
    return this.getRedisUrl()
      ? QUEUE_WORKER_MODES.INTEGRATED
      : QUEUE_WORKER_MODES.DISABLED;
  }

  isQueueEnabled(): boolean {
    return (
      this.getWorkerMode() !== QUEUE_WORKER_MODES.DISABLED &&
      Boolean(this.getRedisUrl())
    );
  }

  shouldRunWorkers(): boolean {
    const mode = this.getWorkerMode();
    return (
      Boolean(this.getRedisUrl()) &&
      (mode === QUEUE_WORKER_MODES.INTEGRATED ||
        mode === QUEUE_WORKER_MODES.WORKER)
    );
  }

  getConcurrency(): number {
    return this.configService.get<number>('QUEUE_CONCURRENCY') ?? 5;
  }

  getDefaultJobTimeoutMs(): number {
    return this.configService.get<number>('QUEUE_JOB_TIMEOUT_MS') ?? 120_000;
  }

  getShutdownGraceMs(): number {
    return this.configService.get<number>('QUEUE_SHUTDOWN_GRACE_MS') ?? 30_000;
  }

  getKeyPrefix(): string {
    return (
      this.configService.get<string>('QUEUE_KEY_PREFIX') ?? 'optica:bullmq'
    );
  }

  getRetryProfile(profileName: RetryProfileName): RetryProfileConfig {
    return RETRY_PROFILE_CONFIGS[profileName];
  }

  buildBullMqJobOptions(
    profileName: RetryProfileName = RETRY_PROFILES.TRANSIENT_INFRA,
    overrides?: { jobId?: string; delayMs?: number; priority?: number },
  ): JobsOptions {
    const profile = this.getRetryProfile(profileName);
    return {
      jobId: overrides?.jobId,
      delay: overrides?.delayMs,
      priority: overrides?.priority,
      attempts: profile.attempts,
      backoff:
        profile.attempts > 1
          ? {
              type: 'exponential',
              delay: profile.initialDelayMs,
              jitter: profile.jitter,
            }
          : undefined,
      removeOnComplete: { count: profile.removeOnCompleteCount },
      removeOnFail: { count: profile.removeOnFailCount },
    };
  }
}
