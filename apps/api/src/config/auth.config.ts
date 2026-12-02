import { registerAs } from '@nestjs/config';

export interface AuthConfig {
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessExpiresIn: string;
  jwtRefreshExpiresDays: number;
  cookieSecure: boolean;
  cookieSameSite: 'lax' | 'strict' | 'none';
  googleClientId?: string;
  googleClientSecret?: string;
  googleRedirectUri?: string;
  appWebUrl: string;
}

export const authConfig = registerAs('auth', (): AuthConfig => {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  const rawRefreshDays = Number(process.env.JWT_REFRESH_EXPIRES_DAYS);
  const jwtRefreshExpiresDays =
    Number.isFinite(rawRefreshDays) && rawRefreshDays > 0 ? rawRefreshDays : 30;
  const rawCookieSecure = process.env.COOKIE_SECURE;
  const cookieSecure =
    rawCookieSecure !== undefined
      ? rawCookieSecure === 'true'
      : nodeEnv === 'production';
  const rawSameSite = process.env.COOKIE_SAME_SITE;
  const cookieSameSite =
    rawSameSite === 'strict' || rawSameSite === 'none' || rawSameSite === 'lax'
      ? rawSameSite
      : 'lax';

  return {
    jwtAccessSecret:
      process.env.JWT_ACCESS_SECRET ??
      'optica-dev-access-secret-not-for-production',
    jwtRefreshSecret:
      process.env.JWT_REFRESH_SECRET ??
      'optica-dev-refresh-secret-not-for-production',
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN ?? '15m',
    jwtRefreshExpiresDays,
    cookieSecure,
    cookieSameSite,
    googleClientId: process.env.GOOGLE_CLIENT_ID || undefined,
    googleClientSecret: process.env.GOOGLE_CLIENT_SECRET || undefined,
    googleRedirectUri: process.env.GOOGLE_REDIRECT_URI || undefined,
    appWebUrl: process.env.APP_WEB_URL ?? 'http://localhost:3000',
  };
});
