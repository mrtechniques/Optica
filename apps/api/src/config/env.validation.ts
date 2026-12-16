import { z } from 'zod';
import { API_PREFIX, DEFAULT_API_PORT } from '@optica/shared';

const envSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'test', 'staging', 'production'])
    .default('development'),
  APP_NAME: z.string().trim().min(1).default('OPTICA'),
  APP_VERSION: z.string().trim().min(1).default('0.1.0'),
  API_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  API_PREFIX: z.string().trim().min(1).default(API_PREFIX),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  SWAGGER_ENABLED: z.enum(['true', 'false']).optional(),
  DATABASE_URL: z.string().trim().min(1).optional(),
  REDIS_URL: z.string().trim().min(1).optional(),
  JWT_ACCESS_SECRET: z.string().min(16).optional(),
  JWT_REFRESH_SECRET: z.string().min(16).optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().trim().min(1).default('15m'),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  COOKIE_SECURE: z.enum(['true', 'false']).optional(),
  COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
  GOOGLE_CLIENT_ID: z.string().trim().optional(),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
  GOOGLE_REDIRECT_URI: z.string().trim().optional(),
  APP_WEB_URL: z.string().trim().default('http://localhost:3000'),
  DOCUMENT_STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  DOCUMENT_LOCAL_STORAGE_ROOT: z.string().trim().optional(),
  DOCUMENT_S3_ENDPOINT: z.string().trim().optional(),
  DOCUMENT_S3_REGION: z.string().trim().optional(),
  DOCUMENT_S3_BUCKET: z.string().trim().optional(),
  DOCUMENT_S3_ACCESS_KEY_ID: z.string().trim().optional(),
  DOCUMENT_S3_SECRET_ACCESS_KEY: z.string().trim().optional(),
  DOCUMENT_S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('false'),
  DOCUMENT_S3_SERVER_SIDE_ENCRYPTION: z.string().trim().optional(),
  DOCUMENT_S3_REQUEST_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(300000)
    .default(30000),
  DOCUMENT_SCANNER_PROVIDER: z.enum(['disabled', 'clamav']).default('disabled'),
  DOCUMENT_CLAMAV_HOST: z.string().trim().default('127.0.0.1'),
  DOCUMENT_CLAMAV_PORT: z.coerce.number().int().min(1).max(65535).default(3310),
  DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(500)
    .max(30000)
    .default(5000),
  DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(300000)
    .default(60000),
  DOCUMENT_CLAMAV_MAX_STREAM_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(524288000)
    .default(104857600),
  DOCUMENT_ALLOW_UNSCANNED_RETRIEVAL: z
    .enum(['true', 'false'])
    .default('false'),
  QUEUE_WORKER_MODE: z
    .enum(['integrated', 'worker', 'api_only', 'disabled'])
    .optional(),
  QUEUE_CONCURRENCY: z.coerce.number().int().min(1).max(100).default(5),
  QUEUE_JOB_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3600000)
    .default(120000),
  QUEUE_SHUTDOWN_GRACE_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(300000)
    .default(30000),
  QUEUE_KEY_PREFIX: z.string().trim().min(1).default('optica:bullmq'),
  DOCUMENT_UPLOAD_CLEANUP_ENABLED: z.enum(['true', 'false']).default('false'),
  DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED: z
    .enum(['true', 'false'])
    .default('false'),
  DOCUMENT_UPLOAD_CLEANUP_BATCH_SIZE: z.coerce
    .number()
    .int()
    .min(1)
    .max(500)
    .default(100),
  DOCUMENT_UPLOAD_CLEANUP_GRACE_PERIOD_MINUTES: z.coerce
    .number()
    .int()
    .min(0)
    .max(10080)
    .default(15),
  DOCUMENT_UPLOAD_CLEANUP_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(1)
    .max(1440)
    .default(15),
  DOCUMENT_STORAGE_RECONCILIATION_ENABLED: z
    .enum(['true', 'false'])
    .default('false'),
  DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED: z
    .enum(['true', 'false'])
    .default('false'),
  DOCUMENT_STORAGE_RECONCILIATION_INTERVAL_MINUTES: z.coerce
    .number()
    .int()
    .min(5)
    .max(43200)
    .default(1440),
  DOCUMENT_STORAGE_ORPHAN_GRACE_HOURS: z.coerce
    .number()
    .int()
    .min(1)
    .max(720)
    .default(24),
  DOCUMENT_STORAGE_RECONCILIATION_BATCH_SIZE: z.coerce
    .number()
    .int()
    .min(10)
    .max(1000)
    .default(200),
  DOCUMENT_STORAGE_RECONCILIATION_CONCURRENCY: z.coerce
    .number()
    .int()
    .min(1)
    .max(16)
    .default(4),
});

export interface ValidatedEnv {
  NODE_ENV: 'development' | 'test' | 'staging' | 'production';
  APP_NAME: string;
  APP_VERSION: string;
  API_PORT: number;
  API_PREFIX: string;
  CORS_ORIGINS: string[];
  LOG_LEVEL: 'debug' | 'info' | 'warn' | 'error';
  SWAGGER_ENABLED: boolean;
  DATABASE_URL?: string;
  REDIS_URL?: string;
  JWT_ACCESS_SECRET: string;
  JWT_REFRESH_SECRET: string;
  JWT_ACCESS_EXPIRES_IN: string;
  JWT_REFRESH_EXPIRES_DAYS: number;
  COOKIE_SECURE: boolean;
  COOKIE_SAME_SITE: 'lax' | 'strict' | 'none';
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  APP_WEB_URL: string;
  DOCUMENT_STORAGE_PROVIDER: 'local' | 's3';
  DOCUMENT_LOCAL_STORAGE_ROOT?: string;
  DOCUMENT_S3_ENDPOINT?: string;
  DOCUMENT_S3_REGION?: string;
  DOCUMENT_S3_BUCKET?: string;
  DOCUMENT_S3_ACCESS_KEY_ID?: string;
  DOCUMENT_S3_SECRET_ACCESS_KEY?: string;
  DOCUMENT_S3_FORCE_PATH_STYLE: boolean;
  DOCUMENT_S3_SERVER_SIDE_ENCRYPTION?: string;
  DOCUMENT_S3_REQUEST_TIMEOUT_MS: number;
  DOCUMENT_SCANNER_PROVIDER: 'disabled' | 'clamav';
  DOCUMENT_CLAMAV_HOST: string;
  DOCUMENT_CLAMAV_PORT: number;
  DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS: number;
  DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS: number;
  DOCUMENT_CLAMAV_MAX_STREAM_BYTES: number;
  DOCUMENT_ALLOW_UNSCANNED_RETRIEVAL: boolean;
  QUEUE_WORKER_MODE: 'integrated' | 'worker' | 'api_only' | 'disabled';
  QUEUE_CONCURRENCY: number;
  QUEUE_JOB_TIMEOUT_MS: number;
  QUEUE_SHUTDOWN_GRACE_MS: number;
  QUEUE_KEY_PREFIX: string;
  DOCUMENT_UPLOAD_CLEANUP_ENABLED: boolean;
  DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED: boolean;
  DOCUMENT_UPLOAD_CLEANUP_BATCH_SIZE: number;
  DOCUMENT_UPLOAD_CLEANUP_GRACE_PERIOD_MINUTES: number;
  DOCUMENT_UPLOAD_CLEANUP_INTERVAL_MINUTES: number;
  DOCUMENT_STORAGE_RECONCILIATION_ENABLED: boolean;
  DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED: boolean;
  DOCUMENT_STORAGE_RECONCILIATION_INTERVAL_MINUTES: number;
  DOCUMENT_STORAGE_ORPHAN_GRACE_HOURS: number;
  DOCUMENT_STORAGE_RECONCILIATION_BATCH_SIZE: number;
  DOCUMENT_STORAGE_RECONCILIATION_CONCURRENCY: number;
}

export function validateEnv(config: Record<string, unknown>): ValidatedEnv {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  const data = parsed.data;
  if (data.NODE_ENV === 'production') {
    if (!data.DATABASE_URL) {
      throw new Error(
        'Invalid environment configuration: DATABASE_URL is required in production',
      );
    }
    if (!data.JWT_ACCESS_SECRET || !data.JWT_REFRESH_SECRET) {
      throw new Error(
        'Invalid environment configuration: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET are required in production',
      );
    }
  }

  const resolvedQueueMode: 'integrated' | 'worker' | 'api_only' | 'disabled' =
    data.QUEUE_WORKER_MODE ?? (data.REDIS_URL ? 'integrated' : 'disabled');

  if (
    data.NODE_ENV === 'production' &&
    resolvedQueueMode !== 'disabled' &&
    !data.REDIS_URL
  ) {
    throw new Error(
      'Invalid environment configuration: REDIS_URL is required in production when QUEUE_WORKER_MODE is not disabled',
    );
  }

  const cleanupEnabled = data.DOCUMENT_UPLOAD_CLEANUP_ENABLED === 'true';
  const cleanupSchedulerEnabled =
    data.DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED === 'true';

  if (cleanupSchedulerEnabled && !cleanupEnabled) {
    throw new Error(
      'Invalid environment configuration: DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED requires DOCUMENT_UPLOAD_CLEANUP_ENABLED=true',
    );
  }

  if (
    data.NODE_ENV === 'production' &&
    (cleanupEnabled || cleanupSchedulerEnabled) &&
    (resolvedQueueMode === 'disabled' || !data.REDIS_URL)
  ) {
    throw new Error(
      'Invalid environment configuration: DOCUMENT_UPLOAD_CLEANUP_ENABLED requires Redis and non-disabled QUEUE_WORKER_MODE in production',
    );
  }

  const reconciliationEnabled =
    data.DOCUMENT_STORAGE_RECONCILIATION_ENABLED === 'true';
  const reconciliationSchedulerEnabled =
    data.DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED === 'true';

  if (reconciliationSchedulerEnabled && !reconciliationEnabled) {
    throw new Error(
      'Invalid environment configuration: DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED requires DOCUMENT_STORAGE_RECONCILIATION_ENABLED=true',
    );
  }

  if (
    data.NODE_ENV === 'production' &&
    (reconciliationEnabled || reconciliationSchedulerEnabled) &&
    (resolvedQueueMode === 'disabled' || !data.REDIS_URL)
  ) {
    throw new Error(
      'Invalid environment configuration: DOCUMENT_STORAGE_RECONCILIATION_ENABLED requires Redis and non-disabled QUEUE_WORKER_MODE in production',
    );
  }

  const resolvedPort = data.API_PORT ?? data.PORT ?? DEFAULT_API_PORT;
  const corsOrigins = data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const swaggerEnabled =
    data.SWAGGER_ENABLED !== undefined
      ? data.SWAGGER_ENABLED === 'true'
      : data.NODE_ENV !== 'production';

  const cookieSecure =
    data.COOKIE_SECURE !== undefined
      ? data.COOKIE_SECURE === 'true'
      : data.NODE_ENV === 'production';

  if (data.COOKIE_SAME_SITE === 'none' && !cookieSecure) {
    throw new Error(
      'Invalid environment configuration: COOKIE_SAME_SITE=none requires COOKIE_SECURE=true',
    );
  }

  if (data.DOCUMENT_STORAGE_PROVIDER === 's3') {
    if (
      !data.DOCUMENT_S3_REGION ||
      !data.DOCUMENT_S3_BUCKET ||
      !data.DOCUMENT_S3_ACCESS_KEY_ID ||
      !data.DOCUMENT_S3_SECRET_ACCESS_KEY
    ) {
      throw new Error(
        'Invalid environment configuration: DOCUMENT_S3_REGION, DOCUMENT_S3_BUCKET, DOCUMENT_S3_ACCESS_KEY_ID, and DOCUMENT_S3_SECRET_ACCESS_KEY are required when DOCUMENT_STORAGE_PROVIDER=s3',
      );
    }
  }

  return {
    NODE_ENV: data.NODE_ENV,
    APP_NAME: data.APP_NAME,
    APP_VERSION: data.APP_VERSION,
    API_PORT: resolvedPort,
    API_PREFIX: data.API_PREFIX.replace(/^\/+|\/+$/g, ''),
    CORS_ORIGINS: corsOrigins,
    LOG_LEVEL: data.LOG_LEVEL,
    SWAGGER_ENABLED: swaggerEnabled,
    DATABASE_URL: data.DATABASE_URL,
    REDIS_URL: data.REDIS_URL,
    JWT_ACCESS_SECRET:
      data.JWT_ACCESS_SECRET ?? 'optica-dev-access-secret-not-for-production',
    JWT_REFRESH_SECRET:
      data.JWT_REFRESH_SECRET ?? 'optica-dev-refresh-secret-not-for-production',
    JWT_ACCESS_EXPIRES_IN: data.JWT_ACCESS_EXPIRES_IN,
    JWT_REFRESH_EXPIRES_DAYS: data.JWT_REFRESH_EXPIRES_DAYS,
    COOKIE_SECURE: cookieSecure,
    COOKIE_SAME_SITE: data.COOKIE_SAME_SITE,
    GOOGLE_CLIENT_ID: data.GOOGLE_CLIENT_ID || undefined,
    GOOGLE_CLIENT_SECRET: data.GOOGLE_CLIENT_SECRET || undefined,
    GOOGLE_REDIRECT_URI: data.GOOGLE_REDIRECT_URI || undefined,
    APP_WEB_URL: data.APP_WEB_URL,
    DOCUMENT_STORAGE_PROVIDER: data.DOCUMENT_STORAGE_PROVIDER,
    DOCUMENT_LOCAL_STORAGE_ROOT: data.DOCUMENT_LOCAL_STORAGE_ROOT || undefined,
    DOCUMENT_S3_ENDPOINT: data.DOCUMENT_S3_ENDPOINT || undefined,
    DOCUMENT_S3_REGION: data.DOCUMENT_S3_REGION || undefined,
    DOCUMENT_S3_BUCKET: data.DOCUMENT_S3_BUCKET || undefined,
    DOCUMENT_S3_ACCESS_KEY_ID: data.DOCUMENT_S3_ACCESS_KEY_ID || undefined,
    DOCUMENT_S3_SECRET_ACCESS_KEY:
      data.DOCUMENT_S3_SECRET_ACCESS_KEY || undefined,
    DOCUMENT_S3_FORCE_PATH_STYLE: data.DOCUMENT_S3_FORCE_PATH_STYLE === 'true',
    DOCUMENT_S3_SERVER_SIDE_ENCRYPTION:
      data.DOCUMENT_S3_SERVER_SIDE_ENCRYPTION || undefined,
    DOCUMENT_S3_REQUEST_TIMEOUT_MS: data.DOCUMENT_S3_REQUEST_TIMEOUT_MS,
    DOCUMENT_SCANNER_PROVIDER: data.DOCUMENT_SCANNER_PROVIDER,
    DOCUMENT_CLAMAV_HOST: data.DOCUMENT_CLAMAV_HOST,
    DOCUMENT_CLAMAV_PORT: data.DOCUMENT_CLAMAV_PORT,
    DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS: data.DOCUMENT_CLAMAV_CONNECT_TIMEOUT_MS,
    DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS: data.DOCUMENT_CLAMAV_SCAN_TIMEOUT_MS,
    DOCUMENT_CLAMAV_MAX_STREAM_BYTES: data.DOCUMENT_CLAMAV_MAX_STREAM_BYTES,
    DOCUMENT_ALLOW_UNSCANNED_RETRIEVAL:
      data.DOCUMENT_ALLOW_UNSCANNED_RETRIEVAL === 'true',
    QUEUE_WORKER_MODE: resolvedQueueMode,
    QUEUE_CONCURRENCY: data.QUEUE_CONCURRENCY,
    QUEUE_JOB_TIMEOUT_MS: data.QUEUE_JOB_TIMEOUT_MS,
    QUEUE_SHUTDOWN_GRACE_MS: data.QUEUE_SHUTDOWN_GRACE_MS,
    QUEUE_KEY_PREFIX: data.QUEUE_KEY_PREFIX,
    DOCUMENT_UPLOAD_CLEANUP_ENABLED: cleanupEnabled,
    DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ENABLED: cleanupSchedulerEnabled,
    DOCUMENT_UPLOAD_CLEANUP_BATCH_SIZE: data.DOCUMENT_UPLOAD_CLEANUP_BATCH_SIZE,
    DOCUMENT_UPLOAD_CLEANUP_GRACE_PERIOD_MINUTES:
      data.DOCUMENT_UPLOAD_CLEANUP_GRACE_PERIOD_MINUTES,
    DOCUMENT_UPLOAD_CLEANUP_INTERVAL_MINUTES:
      data.DOCUMENT_UPLOAD_CLEANUP_INTERVAL_MINUTES,
    DOCUMENT_STORAGE_RECONCILIATION_ENABLED: reconciliationEnabled,
    DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ENABLED:
      reconciliationSchedulerEnabled,
    DOCUMENT_STORAGE_RECONCILIATION_INTERVAL_MINUTES:
      data.DOCUMENT_STORAGE_RECONCILIATION_INTERVAL_MINUTES,
    DOCUMENT_STORAGE_ORPHAN_GRACE_HOURS:
      data.DOCUMENT_STORAGE_ORPHAN_GRACE_HOURS,
    DOCUMENT_STORAGE_RECONCILIATION_BATCH_SIZE:
      data.DOCUMENT_STORAGE_RECONCILIATION_BATCH_SIZE,
    DOCUMENT_STORAGE_RECONCILIATION_CONCURRENCY:
      data.DOCUMENT_STORAGE_RECONCILIATION_CONCURRENCY,
  };
}
