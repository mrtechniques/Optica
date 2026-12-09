import { webEnv } from './env';
import { ApiClientError } from './api-client';

let inMemoryPortalAccessToken: string | null = null;
let inMemoryPortalOrgId: string | null = null;

export interface PortalOrganizationSummary {
  organizationId: string;
  organizationName: string;
  organizationStatus: string;
  customerId: string;
  customerNumber: string;
  displayName: string;
  isActiveSelection?: boolean;
}

export interface PortalAuthSession {
  accessToken: string;
  activeOrganizationId: string | null;
  account: {
    id: string;
    email: string;
    fullName: string;
    emailVerified: boolean;
  };
  organizations: PortalOrganizationSummary[];
}

export function setPortalSessionState(
  accessToken: string | null,
  organizationId?: string | null,
): void {
  inMemoryPortalAccessToken = accessToken;
  if (organizationId !== undefined) {
    inMemoryPortalOrgId = organizationId;
  }
}

export function getPortalAccessToken(): string | null {
  return inMemoryPortalAccessToken;
}

export function getPortalOrganizationId(): string | null {
  return inMemoryPortalOrgId;
}

async function tryRefreshPortalToken(): Promise<string | null> {
  const res = await fetch(`${webEnv.apiUrl}/api/v1/portal/auth/refresh`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  if (!res.ok) return null;
  const payload = await res.json().catch(() => null);
  const data = (payload?.data ?? payload) as PortalAuthSession | null;
  if (!data?.accessToken) return null;
  inMemoryPortalAccessToken = data.accessToken;
  inMemoryPortalOrgId = data.activeOrganizationId ?? inMemoryPortalOrgId;
  return data.accessToken;
}

export async function portalApiRequest<T>(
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
    if (!inMemoryPortalAccessToken) {
      await tryRefreshPortalToken();
    }
    if (inMemoryPortalAccessToken) {
      headers.Authorization = `Bearer ${inMemoryPortalAccessToken}`;
    }
    if (inMemoryPortalOrgId) {
      headers['x-organization-id'] = inMemoryPortalOrgId;
    }
  }

  const response = await fetch(url, {
    method: options.method ?? 'GET',
    credentials: 'include',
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
      `Portal request failed (${response.status})`;
    const code = payload?.error?.code ?? 'PORTAL_API_ERROR';
    throw new ApiClientError(response.status, code, message);
  }

  return (payload?.data ?? payload) as T;
}

export interface PortalDocumentAccessResponse {
  documentId: string;
  fileName: string;
  category: string;
  accessUrl: string;
  streamUrl?: string;
  accessToken?: string;
  tokenHeader?: string;
  expiresAt: string;
}

export async function fetchPortalDocumentStream(
  documentId: string,
): Promise<{ blob: Blob; fileName: string; contentType: string }> {
  const access = await portalApiRequest<PortalDocumentAccessResponse>(
    `/portal/documents/${documentId}/access`,
  );
  if (!access.streamUrl || !access.accessToken) {
    throw new ApiClientError(
      400,
      'PORTAL_DOCUMENT_STREAM_UNAVAILABLE',
      'Document stream credentials were not provided',
    );
  }

  if (!inMemoryPortalAccessToken) {
    await tryRefreshPortalToken();
  }

  const headers: Record<string, string> = {
    [access.tokenHeader ?? 'X-Document-Access-Token']: access.accessToken,
  };
  if (inMemoryPortalAccessToken) {
    headers.Authorization = `Bearer ${inMemoryPortalAccessToken}`;
  }
  if (inMemoryPortalOrgId) {
    headers['x-organization-id'] = inMemoryPortalOrgId;
  }

  const streamPath = access.streamUrl.startsWith('/api/v1')
    ? access.streamUrl
    : `/api/v1${access.streamUrl.startsWith('/') ? access.streamUrl : `/${access.streamUrl}`}`;
  const response = await fetch(`${webEnv.apiUrl}${streamPath}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      'PORTAL_DOCUMENT_STREAM_ERROR',
      `Failed to stream portal document (${response.status})`,
    );
  }

  const blob = await response.blob();
  return {
    blob,
    fileName: access.fileName,
    contentType:
      response.headers.get('content-type') ?? 'application/octet-stream',
  };
}
