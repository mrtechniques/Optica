import { apiRequest } from './api-client';

export interface PurgeEligibilitySummary {
  eligible: boolean;
  reasons: string[];
  checkedAt: string;
  documentStatus: string;
  retentionStatus: string;
  retentionUntil: string | null;
  requiresLegalReview: boolean;
  requiresSeparateApprover: boolean;
  activeHoldCount: number;
}

export interface DocumentPurgeRequestItem {
  id: string;
  organizationId: string;
  documentId: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'EXPIRED';
  requesterUserId: string;
  requestReason: string;
  requestedAt: string;
  expiresAt: string;
  requiresLegalReview: boolean;
  requiresSeparateApprover: boolean;
  eligibilitySummary: PurgeEligibilitySummary;
  decisionByUserId: string | null;
  decidedAt: string | null;
  decisionReason: string | null;
  cancelledByUserId: string | null;
  cancelledAt: string | null;
  cancellationReason: string | null;
}

export interface DocumentPurgeTaskVersionItem {
  id: string;
  versionNumber: number;
  outcome:
    | 'PENDING'
    | 'DELETED'
    | 'ALREADY_MISSING'
    | 'SKIPPED_SHARED_REFERENCE'
    | 'FAILED_RETRYABLE'
    | 'UNCERTAIN_OUTCOME';
  providerVerifiedAbsent: boolean;
  sharedReferenceDetected: boolean;
  lastAttemptAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
}

export interface DocumentPurgeTaskItem {
  id: string;
  organizationId: string;
  documentId: string;
  purgeRequestId: string;
  status:
    | 'PENDING'
    | 'CLAIMED'
    | 'IN_PROGRESS'
    | 'PARTIALLY_COMPLETED'
    | 'FAILED_RETRYABLE'
    | 'UNCERTAIN_STORAGE'
    | 'COMPLETED'
    | 'CANCELLED'
    | 'BLOCKED';
  gracePeriodEndsAt: string;
  attemptCount: number;
  maxAttempts: number;
  nextRetryAt: string | null;
  lastErrorCode: string | null;
  lastErrorMessage: string | null;
  blockedReason: string | null;
  quotaReleased: boolean;
  quotaReleasedBytes: string;
  quotaReleasedFileCount: number;
  totalVersions: number;
  completedVersions: number;
  completedAt: string | null;
  createdAt: string;
  versions: DocumentPurgeTaskVersionItem[];
}

export const documentsPurgeApi = {
  listRequests: (status?: string) =>
    apiRequest<{
      items: DocumentPurgeRequestItem[];
      total: number;
      page: number;
      limit: number;
    }>(
      `/documents/purge-requests${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),

  createRequest: (documentId: string, reason: string) =>
    apiRequest<DocumentPurgeRequestItem>(
      `/documents/${encodeURIComponent(documentId)}/purge-requests`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    ),

  approveRequest: (requestId: string, reason: string) =>
    apiRequest<DocumentPurgeRequestItem>(
      `/documents/purge-requests/${encodeURIComponent(requestId)}/approve`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    ),

  rejectRequest: (requestId: string, reason: string) =>
    apiRequest<DocumentPurgeRequestItem>(
      `/documents/purge-requests/${encodeURIComponent(requestId)}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    ),

  cancelRequest: (requestId: string, reason: string) =>
    apiRequest<DocumentPurgeRequestItem>(
      `/documents/purge-requests/${encodeURIComponent(requestId)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({ reason }),
      },
    ),

  createTask: (requestId: string) =>
    apiRequest<DocumentPurgeTaskItem>(
      `/documents/purge-requests/${encodeURIComponent(requestId)}/tasks`,
      {
        method: 'POST',
      },
    ),

  listTasks: (status?: string) =>
    apiRequest<{
      items: DocumentPurgeTaskItem[];
      total: number;
      page: number;
      limit: number;
    }>(
      `/documents/purge-tasks${status ? `?status=${encodeURIComponent(status)}` : ''}`,
    ),
};
