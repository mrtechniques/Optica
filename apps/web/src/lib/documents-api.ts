import { CONTEXT_HEADERS } from '@optica/shared';
import {
  ApiClientError,
  apiRequest,
  getStoredBranchId,
  getStoredOrganizationId,
} from './api-client';
import { webEnv } from './env';

export interface DocumentItem {
  id: string;
  organizationId: string;
  branchId: string | null;
  documentNumber: string;
  title: string;
  description: string | null;
  categoryCode: string;
  documentType: string;
  mimeType: string;
  originalFileName: string;
  fileSizeBytes: string;
  checksumSha256: string;
  scanStatus: string;
  integrityStatus: string;
  status: string;
  visibility: string;
  currentVersionNumber: number;
  uploadedById: string | null;
  retentionStatus: string;
  retentionPolicyId: string | null;
  retentionPolicyVersion: number | null;
  retentionUntil: string | null;
  retentionLockedMinimumUntil: string | null;
  retentionAnchorType: string | null;
  retentionAnchorDate: string | null;
  retentionResolutionNote: string | null;
  legalHold: boolean;
  legalHoldReason: string | null;
  customerId: string | null;
  patientId: string | null;
  salesInvoiceId: string | null;
  deletedAt: string | null;
  purgedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentOverviewResponse {
  counts: {
    totalDocuments: number;
    available: number;
    archived: number;
    deleted: number;
    deletionPending: number;
    purged: number;
    quarantined: number;
    pendingScan: number;
    failed: number;
    pendingUploadSessions: number;
    purgeRequestsPending: number;
    purgeTasksActive: number;
  };
  storage: {
    usedBytes: string;
    reservedBytes: string;
    archivedBytes: string;
    fileCount: number;
    isUnlimited: boolean;
    maxStorageMb: number | null;
    maxBytes: string | null;
    availableBytes: string | null;
    quotaSource: string;
  };
  health: {
    storageProvider: string;
    scannerProvider: string;
    purgeExecutionEnabled: boolean;
    purgeSchedulerEnabled: boolean;
  };
}

export interface DocumentVersionItem {
  id: string;
  documentId: string;
  versionNumber: number;
  originalFileName: string;
  mimeType: string;
  fileSizeBytes: string;
  checksumSha256: string;
  scanStatus: string;
  changeReason: string | null;
  purgedAt: string | null;
  purgeOutcome: string | null;
  createdAt: string;
}

export interface DocumentAccessLogItem {
  id: string;
  documentId: string;
  versionNumber: number | null;
  actorType: string;
  actorId: string | null;
  action: string;
  reason: string | null;
  createdAt: string;
}

export interface RetentionPolicyItem {
  id: string;
  organizationId: string | null;
  policyCode: string;
  version: number;
  scope: 'PLATFORM' | 'ORGANIZATION';
  domain: string;
  name: string;
  categoryCode: string | null;
  anchorType: string;
  retentionDays: number;
  minimumRetentionDays: number | null;
  requiresLegalReview: boolean;
  isActive: boolean;
  effectiveFrom: string;
  supersededAt: string | null;
  changeReason: string | null;
  createdAt: string;
}

export interface LegalHoldCaseItem {
  id: string;
  organizationId: string;
  scopeType: 'DOCUMENT' | 'CUSTOMER' | 'PATIENT' | 'INVOICE' | 'ORGANIZATION';
  targetId: string;
  reason: string;
  referenceNumber: string | null;
  status: 'ACTIVE' | 'RELEASED';
  placedById: string | null;
  placedAt: string;
  releasedById: string | null;
  releasedAt: string | null;
  releaseReason: string | null;
}

export interface LegalHoldEventItem {
  id: string;
  legalHoldCaseId: string;
  action: 'PLACED' | 'EXTENDED' | 'RELEASED';
  actorId: string | null;
  reason: string;
  createdAt: string;
}

export interface ReconciliationReportItem {
  id: string;
  status: string;
  triggerType: string;
  totalObjectsScanned: number;
  totalDocumentsScanned: number;
  issuesFoundCount: number;
  quotaDriftDetected: boolean;
  startedAt: string;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface ReconciliationIssueItem {
  id: string;
  category: string;
  severity: string;
  documentId: string | null;
  description: string;
  createdAt: string;
}

function buildContextHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const orgId = getStoredOrganizationId();
  const branchId = getStoredBranchId();
  if (orgId) headers[CONTEXT_HEADERS.ORGANIZATION_ID] = orgId;
  if (branchId) headers[CONTEXT_HEADERS.BRANCH_ID] = branchId;
  return headers;
}

async function fetchBinary(path: string): Promise<Blob> {
  const res = await fetch(`${webEnv.apiUrl}/api/v1${path}`, {
    method: 'GET',
    credentials: 'include',
    headers: buildContextHeaders(),
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const json = (await res.json()) as { message?: string };
      if (json?.message) message = json.message;
    } catch {
      // ignore non-json error body
    }
    throw new ApiClientError(res.status, 'HTTP_ERROR', message);
  }
  return res.blob();
}

export const documentsApi = {
  getOverview: () => apiRequest<DocumentOverviewResponse>('/documents/overview'),

  listDocuments: (params: {
    search?: string;
    categoryCode?: string;
    status?: string;
    retentionStatus?: string;
    mimeType?: string;
    branchId?: string;
    dateFrom?: string;
    dateTo?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    limit?: number;
  }) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString();
    return apiRequest<{
      items: DocumentItem[];
      total: number;
      page: number;
      limit: number;
    }>(`/documents${suffix ? `?${suffix}` : ''}`);
  },

  uploadNewDocument: async (input: {
    title: string;
    categoryCode: string;
    documentType: string;
    visibility?: string;
    description?: string;
    file: File;
  }) => {
    const session = await apiRequest<{ id: string }>(
      '/documents/upload-sessions',
      {
        method: 'POST',
        body: {
          title: input.title,
          categoryCode: input.categoryCode,
          documentType: input.documentType,
          visibility: input.visibility ?? 'ORGANIZATION',
          description: input.description || undefined,
          originalFileName: input.file.name,
          declaredMimeType: input.file.type || 'application/octet-stream',
          declaredSizeBytes: input.file.size,
        },
      },
    );

    const res = await fetch(
      `${webEnv.apiUrl}/api/v1/documents/upload-sessions/${encodeURIComponent(session.id)}/upload`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...buildContextHeaders(),
          'Content-Type': input.file.type || 'application/octet-stream',
        },
        body: input.file,
      },
    );
    const json = (await res.json()) as {
      data?: { documentId: string };
      documentId?: string;
      message?: string;
    };
    if (!res.ok) {
      throw new ApiClientError(
        res.status,
        'UPLOAD_FAILED',
        json?.message ?? 'Document upload failed',
      );
    }
    return json.data ?? json;
  },

  getDocument: (id: string) =>
    apiRequest<DocumentItem>(`/documents/${encodeURIComponent(id)}`),

  listVersions: (id: string) =>
    apiRequest<DocumentVersionItem[]>(
      `/documents/${encodeURIComponent(id)}/versions`,
    ),

  uploadNewVersion: async (
    documentId: string,
    file: File,
    changeReason: string,
  ) => {
    const qs = new URLSearchParams({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      sizeBytes: String(file.size),
      changeReason,
    });
    const res = await fetch(
      `${webEnv.apiUrl}/api/v1/documents/${encodeURIComponent(documentId)}/versions?${qs.toString()}`,
      {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...buildContextHeaders(),
          'Content-Type': file.type || 'application/octet-stream',
        },
        body: file,
      },
    );
    const json = (await res.json()) as { message?: string; data?: unknown };
    if (!res.ok) {
      throw new ApiClientError(
        res.status,
        'VERSION_UPLOAD_FAILED',
        json?.message ?? 'Version upload failed',
      );
    }
    return json.data ?? json;
  },

  restoreVersion: (documentId: string, versionNumber: number, reason: string) =>
    apiRequest(
      `/documents/${encodeURIComponent(documentId)}/versions/${versionNumber}/restore`,
      {
        method: 'POST',
        body: { reason },
      },
    ),

  archiveDocument: (id: string, reason?: string) =>
    apiRequest(`/documents/${encodeURIComponent(id)}/archive`, {
      method: 'POST',
      body: { reason: reason || undefined },
    }),

  restoreDocument: (id: string, reason?: string) =>
    apiRequest(`/documents/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      body: { reason: reason || undefined },
    }),

  softDeleteDocument: (id: string, reason: string) =>
    apiRequest(`/documents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      body: { reason },
    }),

  recomputeRetention: (id: string, reason?: string) =>
    apiRequest(`/documents/${encodeURIComponent(id)}/retention/recompute`, {
      method: 'POST',
      body: { reason: reason || 'Manual retention recomputation' },
    }),

  listAuditLogs: (documentId?: string) =>
    apiRequest<{ items: DocumentAccessLogItem[]; total: number }>(
      `/documents/audit${documentId ? `?documentId=${encodeURIComponent(documentId)}` : ''}`,
    ),

  downloadBlob: (id: string, versionNumber?: number) =>
    fetchBinary(
      versionNumber
        ? `/documents/${encodeURIComponent(id)}/versions/${versionNumber}/download`
        : `/documents/${encodeURIComponent(id)}/download`,
    ),

  previewBlob: (id: string) =>
    fetchBinary(`/documents/${encodeURIComponent(id)}/preview`),

  listRetentionPolicies: () =>
    apiRequest<RetentionPolicyItem[]>('/documents/retention-policies'),

  createRetentionPolicy: (input: {
    policyCode: string;
    name: string;
    categoryCode?: string;
    domain?: string;
    anchorType: string;
    retentionDays: number;
    minimumRetentionDays?: number;
    requiresLegalReview?: boolean;
    changeReason?: string;
  }) =>
    apiRequest<RetentionPolicyItem>('/documents/retention-policies', {
      method: 'POST',
      body: input,
    }),

  deactivateRetentionPolicy: (policyId: string, reason: string) =>
    apiRequest(
      `/documents/retention-policies/${encodeURIComponent(policyId)}/deactivate`,
      {
        method: 'POST',
        body: { reason },
      },
    ),

  listLegalHolds: (scopeType?: string, status?: string) => {
    const qs = new URLSearchParams();
    if (scopeType) qs.set('scopeType', scopeType);
    if (status) qs.set('status', status);
    const suffix = qs.toString();
    return apiRequest<{ items: LegalHoldCaseItem[]; total: number }>(
      `/documents/legal-holds${suffix ? `?${suffix}` : ''}`,
    );
  },

  placeLegalHold: (input: {
    scopeType: string;
    targetId: string;
    reason: string;
    referenceNumber?: string;
  }) =>
    apiRequest<LegalHoldCaseItem>('/documents/legal-holds', {
      method: 'POST',
      body: input,
    }),

  extendLegalHold: (id: string, reason: string) =>
    apiRequest(`/documents/legal-holds/${encodeURIComponent(id)}/extend`, {
      method: 'POST',
      body: { reason },
    }),

  releaseLegalHold: (id: string, reason: string) =>
    apiRequest(`/documents/legal-holds/${encodeURIComponent(id)}/release`, {
      method: 'POST',
      body: { reason },
    }),

  listLegalHoldEvents: (id: string) =>
    apiRequest<LegalHoldEventItem[]>(
      `/documents/legal-holds/${encodeURIComponent(id)}/events`,
    ),

  listReconciliationReports: () =>
    apiRequest<{ items: ReconciliationReportItem[]; total: number }>(
      '/documents/reconciliation',
    ),

  triggerReconciliation: () =>
    apiRequest<ReconciliationReportItem>('/documents/reconciliation', {
      method: 'POST',
      body: {},
    }),

  listReconciliationIssues: (reportId: string) =>
    apiRequest<{ items: ReconciliationIssueItem[]; total: number }>(
      `/documents/reconciliation/${encodeURIComponent(reportId)}/issues`,
    ),
};
