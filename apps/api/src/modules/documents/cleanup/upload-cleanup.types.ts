export const DOCUMENT_UPLOAD_CLEANUP_JOB = 'document-upload-cleanup';
export const DOCUMENT_UPLOAD_CLEANUP_SCHEDULER_ID =
  'document-upload-cleanup-recurring';
export const DEFAULT_CLEANUP_CLAIM_TTL_MS = 120_000;
export const MAX_CLEANUP_ATTEMPTS = 5;

export interface UploadCleanupJobPayload {
  organizationId?: string;
  batchSize?: number;
  gracePeriodMinutes?: number;
  dryRun?: boolean;
  requestedByAdminId?: string;
}

export interface ClaimedUploadSession {
  id: string;
  organizationId: string;
  branchId: string | null;
  storageKey: string;
  reservedBytes: bigint;
  status: string;
  cleanupPending: boolean;
  cleanupClaimToken: string;
  cleanupAttemptCount: number;
  createdById: string | null;
  recoveredStaleClaim: boolean;
}

export interface ClaimedUploadAttempt {
  id: string;
  organizationId: string;
  uploadSessionId: string;
  storageKey: string;
  status: string;
  cleanupPending: boolean;
  ioOutcome: string | null;
  ioCompletedAt: Date | null;
  cleanupState: string | null;
  cleanupClaimToken: string;
  cleanupAttemptCount: number;
  recoveredStaleClaim: boolean;
}

export interface UploadCleanupBatchSummary {
  dryRun: boolean;
  eligibleSessions: number;
  eligibleAttempts: number;
  claimedSessions: number;
  claimedAttempts: number;
  cleanedSessions: number;
  cleanedAttempts: number;
  failedCount: number;
  releasedQuotaBytes: number;
  recoveredClaims: number;
  skippedProtectedCount: number;
  startedAt: string;
  completedAt: string;
  jobId?: string;
}

export interface CleanupEligibilitySnapshot {
  cleanupEnabled: boolean;
  schedulerEnabled: boolean;
  gracePeriodMinutes: number;
  eligibleSessionsCount: number;
  eligibleAttemptsCount: number;
  cleanupPendingCount: number;
  staleClaimsCount: number;
  estimatedReleasableBytes: number;
  checkedAt: string;
}
