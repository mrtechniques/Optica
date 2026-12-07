import { webEnv } from './env';
import { ApiClientError } from './api-client';

const PLATFORM_ACCESS_TOKEN_KEY = 'optica.platformAccessToken';
const PLATFORM_REFRESH_TOKEN_KEY = 'optica.platformRefreshToken';

export interface PlatformAdminProfile {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status?: string;
  permissions: string[];
  lastLoginAt?: string | null;
}

export interface PlatformAuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  expiresAt: string;
  admin: PlatformAdminProfile;
}

export function getPlatformAccessToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(PLATFORM_ACCESS_TOKEN_KEY);
}

export function getPlatformRefreshToken(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(PLATFORM_REFRESH_TOKEN_KEY);
}

export function setPlatformTokens(
  accessToken: string | null,
  refreshToken: string | null,
): void {
  if (typeof window === 'undefined') return;
  if (accessToken) {
    window.localStorage.setItem(PLATFORM_ACCESS_TOKEN_KEY, accessToken);
  } else {
    window.localStorage.removeItem(PLATFORM_ACCESS_TOKEN_KEY);
  }
  if (refreshToken) {
    window.localStorage.setItem(PLATFORM_REFRESH_TOKEN_KEY, refreshToken);
  } else {
    window.localStorage.removeItem(PLATFORM_REFRESH_TOKEN_KEY);
  }
}

export async function platformApiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    skipAuth?: boolean;
  } = {},
): Promise<T> {
  const url = `${webEnv.apiUrl}/api/v1${path.startsWith('/') ? path : `/${path}`}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (!options.skipAuth) {
    const token = getPlatformAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body:
      options.body !== undefined
        ? typeof options.body === 'string'
          ? options.body
          : JSON.stringify(options.body)
        : undefined,
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      payload?.error?.message ??
      payload?.message ??
      `Platform request failed (${response.status})`;
    const code = payload?.error?.code ?? 'PLATFORM_API_ERROR';
    throw new ApiClientError(response.status, code, message);
  }

  return (payload?.data ?? payload) as T;
}
