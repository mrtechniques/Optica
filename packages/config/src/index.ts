export type AppEnvironment = 'development' | 'test' | 'staging' | 'production';

export interface PlatformDefaults {
  readonly apiPort: number;
  readonly webPort: number;
  readonly apiPrefix: string;
  readonly defaultCurrency: string;
  readonly defaultCountryCode: string;
  readonly defaultTimezone: string;
}

export const PLATFORM_DEFAULTS: PlatformDefaults = {
  apiPort: 4000,
  webPort: 3000,
  apiPrefix: 'api/v1',
  defaultCurrency: 'INR',
  defaultCountryCode: 'IN',
  defaultTimezone: 'Asia/Kolkata',
} as const;

export function parseAppEnvironment(value?: string): AppEnvironment {
  if (
    value === 'development' ||
    value === 'test' ||
    value === 'staging' ||
    value === 'production'
  ) {
    return value;
  }
  return 'development';
}
