import { createHash } from 'node:crypto';

export const DOCUMENT_STORAGE_RECONCILIATION_JOB =
  'document-storage-reconciliation';
export const DOCUMENT_STORAGE_RECONCILIATION_SCHEDULER_ID =
  'document-storage-reconciliation-recurring';

export interface ReconciliationRunOptions {
  organizationId: string;
  dryRun?: boolean;
  orphanGraceHours?: number;
  batchSize?: number;
  checksumSampleRate?: number;
  fullChecksumVerification?: boolean;
  initiatedBy?: string;
  jobId?: string;
  signal?: AbortSignal;
}

export interface QuotaCountersSnapshot {
  usedBytes: number;
  reservedBytes: number;
  archivedBytes: number;
  fileCount: number;
}

export interface QuotaDriftSummary {
  recorded: QuotaCountersSnapshot;
  expected: QuotaCountersSnapshot;
  drift: QuotaCountersSnapshot;
  hasDrift: boolean;
}

export function hashStorageKeyForIssue(storageKey: string): string {
  return createHash('sha256').update(storageKey).digest('hex');
}
