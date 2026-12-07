import {
  ApiErrorResponse,
  ApiSuccessResponse,
  CONTEXT_HEADERS,
  ResolvedTenantContext,
} from '@optica/shared';
import { webEnv } from './env';

const ORG_STORAGE_KEY = 'optica.activeOrganizationId';
const BRANCH_STORAGE_KEY = 'optica.activeBranchId';

export class ApiClientError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: Array<{ field?: string; message: string }>,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export function getStoredOrganizationId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(ORG_STORAGE_KEY);
}

export function setStoredOrganizationId(organizationId: string | null): void {
  if (typeof window === 'undefined') return;
  if (organizationId) {
    window.localStorage.setItem(ORG_STORAGE_KEY, organizationId);
  } else {
    window.localStorage.removeItem(ORG_STORAGE_KEY);
  }
}

export function getStoredBranchId(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem(BRANCH_STORAGE_KEY);
}

export function setStoredBranchId(branchId: string | null): void {
  if (typeof window === 'undefined') return;
  if (branchId) {
    window.localStorage.setItem(BRANCH_STORAGE_KEY, branchId);
  } else {
    window.localStorage.removeItem(BRANCH_STORAGE_KEY);
  }
}

export function clearStoredContext(): void {
  setStoredOrganizationId(null);
  setStoredBranchId(null);
}

interface RequestOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  organizationId?: string | null;
  branchId?: string | null;
  skipRefreshRetry?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const {
    body,
    organizationId,
    branchId,
    skipRefreshRetry = false,
    headers: customHeaders,
    ...rest
  } = options;

  const headers = new Headers(customHeaders);
  if (body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const resolvedOrgId =
    organizationId !== undefined ? organizationId : getStoredOrganizationId();
  if (resolvedOrgId) {
    headers.set(CONTEXT_HEADERS.ORGANIZATION_ID, resolvedOrgId);
  }

  const resolvedBranchId =
    branchId !== undefined ? branchId : getStoredBranchId();
  if (resolvedBranchId) {
    headers.set(CONTEXT_HEADERS.BRANCH_ID, resolvedBranchId);
  }

  const url = `${webEnv.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const response = await fetch(url, {
    ...rest,
    headers,
    credentials: 'include',
    body:
      body !== undefined
        ? typeof body === 'string'
          ? body
          : JSON.stringify(body)
        : undefined,
  });

  if (
    response.status === 401 &&
    !skipRefreshRetry &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/register')
  ) {
    const refreshed = await fetch(`${webEnv.apiUrl}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });

    if (refreshed.ok) {
      return apiRequest<T>(path, { ...options, skipRefreshRetry: true });
    }
  }

  const json = (await response.json()) as
    | ApiSuccessResponse<T>
    | ApiErrorResponse;

  if (!response.ok || !json.success) {
    const err = (json as ApiErrorResponse).error;
    throw new ApiClientError(
      err?.statusCode ?? response.status,
      err?.code ?? 'API_ERROR',
      err?.message ?? 'Request failed',
      err?.details,
    );
  }

  return json.data;
}

export interface AuthUserSummary {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  isSuperAdmin: boolean;
  emailVerified: boolean;
}

export interface FullClientTenantContext extends ResolvedTenantContext {
  organizationName: string;
  organizationSlug: string;
  activeBranchName: string | null;
  authorizedBranches: Array<{
    id: string;
    code: string;
    name: string;
    isHeadquarters: boolean;
    isManager: boolean;
  }>;
  roles: Array<{
    id: string;
    code: string;
    name: string;
    branchId: string | null;
  }>;
  enabledModules: string[];
  subscriptionStatus: string | null;
  planCode: string | null;
  maxBranches: number | null;
}

export interface AuthResponsePayload {
  accessToken: string;
  refreshToken: string;
  user: AuthUserSummary;
  context: FullClientTenantContext | null;
}

export interface MeResponsePayload {
  user: AuthUserSummary;
  organizations: Array<{
    id: string;
    name: string;
    slug: string;
    countryCode: string;
    currencyCode: string;
    defaultBranchId: string | null;
  }>;
  context: FullClientTenantContext | null;
}
