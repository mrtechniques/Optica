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
  const resolvedPort = data.API_PORT ?? data.PORT ?? DEFAULT_API_PORT;
  const corsOrigins = data.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const swaggerEnabled =
    data.SWAGGER_ENABLED !== undefined
      ? data.SWAGGER_ENABLED === 'true'
      : data.NODE_ENV !== 'production';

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
  };
}
