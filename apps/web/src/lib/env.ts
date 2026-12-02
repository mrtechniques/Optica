import { PLATFORM_DEFAULTS } from '@optica/config';

export const webEnv = {
  appName: process.env.NEXT_PUBLIC_APP_NAME ?? 'OPTICA',
  apiUrl:
    process.env.NEXT_PUBLIC_API_URL ??
    `http://localhost:${PLATFORM_DEFAULTS.apiPort}/${PLATFORM_DEFAULTS.apiPrefix}`,
} as const;
