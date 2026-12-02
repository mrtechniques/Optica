import { registerAs } from '@nestjs/config';
import { API_PREFIX, DEFAULT_API_PORT } from '@optica/shared';
import { AppEnvironment, parseAppEnvironment } from '@optica/config';

export interface AppConfig {
  nodeEnv: AppEnvironment;
  appName: string;
  appVersion: string;
  port: number;
  apiPrefix: string;
  corsOrigins: string[];
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  swaggerEnabled: boolean;
}

export const appConfig = registerAs('app', (): AppConfig => {
  const nodeEnv = parseAppEnvironment(process.env.NODE_ENV);
  const rawPort = Number(process.env.API_PORT ?? process.env.PORT);
  const port =
    Number.isFinite(rawPort) && rawPort > 0 ? rawPort : DEFAULT_API_PORT;
  const corsRaw = process.env.CORS_ORIGINS ?? 'http://localhost:3000';
  const corsOrigins = corsRaw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);

  const rawSwagger = process.env.SWAGGER_ENABLED;
  const swaggerEnabled =
    rawSwagger !== undefined ? rawSwagger === 'true' : nodeEnv !== 'production';

  const rawLogLevel = process.env.LOG_LEVEL;
  const logLevel =
    rawLogLevel === 'debug' ||
    rawLogLevel === 'info' ||
    rawLogLevel === 'warn' ||
    rawLogLevel === 'error'
      ? rawLogLevel
      : 'info';

  return {
    nodeEnv,
    appName: process.env.APP_NAME ?? 'OPTICA',
    appVersion: process.env.APP_VERSION ?? '0.1.0',
    port,
    apiPrefix: (process.env.API_PREFIX ?? API_PREFIX).replace(/^\/+|\/+$/g, ''),
    corsOrigins,
    logLevel,
    swaggerEnabled,
  };
});
