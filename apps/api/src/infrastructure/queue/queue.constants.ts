export const QUEUE_NAMES = {
  DOCUMENT_OPERATIONS: 'optica-document-operations',
  NOTIFICATION_DISPATCH: 'optica-notification-dispatch',
  REPORT_GENERATION: 'optica-report-generation',
  SUBSCRIPTION_BILLING: 'optica-subscription-billing',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export const ALLOWED_QUEUE_NAMES: ReadonlySet<string> = new Set<string>(
  Object.values(QUEUE_NAMES),
);

export const QUEUE_WORKER_MODES = {
  INTEGRATED: 'integrated',
  WORKER: 'worker',
  API_ONLY: 'api_only',
  DISABLED: 'disabled',
} as const;

export type QueueWorkerMode =
  (typeof QUEUE_WORKER_MODES)[keyof typeof QUEUE_WORKER_MODES];

export const RETRY_PROFILES = {
  TRANSIENT_INFRA: 'TRANSIENT_INFRA',
  RATE_LIMITED: 'RATE_LIMITED',
  PERMANENT_VALIDATION: 'PERMANENT_VALIDATION',
  DB_CONFLICT: 'DB_CONFLICT',
  STORAGE_OUTAGE: 'STORAGE_OUTAGE',
} as const;

export type RetryProfileName =
  (typeof RETRY_PROFILES)[keyof typeof RETRY_PROFILES];
