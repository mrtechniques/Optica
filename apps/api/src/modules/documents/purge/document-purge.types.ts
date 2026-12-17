export const DOCUMENT_PURGE_JOB = 'document-permanent-purge';
export const DOCUMENT_PURGE_SCHEDULER_ID = 'document-permanent-purge-scheduler';

export interface DocumentPurgeJobPayload {
  taskId?: string;
  batchSize?: number;
}
