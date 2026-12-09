import type {
  QueueName,
  QueueWorkerMode,
  RetryProfileName,
} from './queue.constants';

export interface RetryProfileConfig {
  name: RetryProfileName;
  attempts: number;
  initialDelayMs: number;
  maxBackoffMs: number;
  jitter: number;
  removeOnCompleteCount: number;
  removeOnFailCount: number;
}

export interface EnqueueJobOptions {
  jobId?: string;
  retryProfile?: RetryProfileName;
  delayMs?: number;
  priority?: number;
  timeoutMs?: number;
}

export interface EnqueuedJobResult {
  queueName: QueueName;
  jobId: string;
  jobName: string;
}

export interface JobSchedulerRegistrationSpec {
  queueName: QueueName;
  schedulerId: string;
  jobName: string;
  everyMs?: number;
  pattern?: string;
  tz?: string;
  retryProfile?: RetryProfileName;
}

export interface QueueMetricSummary {
  queueName: QueueName;
  waiting: number;
  active: number;
  delayed: number;
  failed: number;
  paused: number;
  stalled: number;
  lastSuccessfulProcessingAt: string | null;
}

export interface QueueHealthSummary {
  status: 'UP' | 'DOWN' | 'DISABLED';
  workerMode: QueueWorkerMode;
  workersActive: boolean;
  redis: {
    configured: boolean;
    status: 'UP' | 'DOWN' | 'DISABLED';
    latencyMs: number | null;
    lastConnectedAt: string | null;
    lastErrorAt: string | null;
  };
  registeredQueues: QueueName[];
  queues: QueueMetricSummary[];
  checkedAt: string;
}

export interface RedactedFailedJobSummary {
  queueName: QueueName;
  jobId: string;
  jobName: string;
  attemptsMade: number;
  failedReason: string;
  timestamp: string | null;
  finishedOn: string | null;
}

export interface DistributedLockOptions {
  ttlMs?: number;
  waitTimeoutMs?: number;
  retryIntervalMs?: number;
}

export interface DistributedLockHandle {
  key: string;
  token: string;
  ttlMs: number;
  acquiredAt: Date;
}
