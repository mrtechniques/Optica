import { CONTEXT_HEADERS } from '@optica/shared';
import {
  ApiClientError,
  apiRequest,
  getStoredBranchId,
  getStoredOrganizationId,
} from './api-client';
import { webEnv } from './env';

export interface DataManagementOverview {
  imports: {
    total: number;
    completed: number;
    failed: number;
    active: number;
  };
  exports: {
    total: number;
    completed: number;
    active: number;
  };
  recentImports: DataImportJobItem[];
  recentExports: Array<{
    id: string;
    category: string;
    format: string;
    status: string;
    rowCount: number;
    createdAt: string;
  }>;
}

export interface DataImportJobItem {
  id: string;
  organizationId: string;
  branchId: string | null;
  requestedByUserId: string;
  confirmedByUserId: string | null;
  entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING' | 'HISTORICAL_MIGRATION';
  format: 'XLSX' | 'JSON' | null;
  status: string;
  duplicatePolicy: 'SKIP' | 'UPDATE_PERMITTED' | 'CREATE_NEW';
  sourceFileName: string | null;
  sourceChecksumSha256: string | null;
  columnMapping: Record<string, string> | null;
  validationSummary: {
    totalRows: number;
    validRows: number;
    warningRows: number;
    duplicateRows: number;
    rejectedRows: number;
  } | null;
  totalRows: number;
  validRows: number;
  warningRows: number;
  duplicateRows: number;
  rejectedRows: number;
  processedRows: number;
  createdCount: number;
  updatedCount: number;
  skippedCount: number;
  failedCount: number;
  isHistoricalMigration: boolean;
  migrationScope: string | null;
  sourceSystemName: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface DataExportJobItem {
  id: string;
  category: string;
  format: 'PDF' | 'XLSX' | 'JSON' | 'CSV';
  status: string;
  rowCount: number;
  fileSizeBytes: string | null;
  outputFileName: string | null;
  expiresAt: string | null;
  failureReason: string | null;
  createdAt: string;
  completedAt: string | null;
}

function contextHeaders(): Record<string, string> {
  const h: Record<string, string> = {};
  const orgId = getStoredOrganizationId();
  const branchId = getStoredBranchId();
  if (orgId) h[CONTEXT_HEADERS.ORGANIZATION_ID] = orgId;
  if (branchId) h[CONTEXT_HEADERS.BRANCH_ID] = branchId;
  return h;
}

async function fetchBlob(path: string): Promise<Blob> {
  const res = await fetch(`${webEnv.apiUrl}/api/v1${path}`, {
    method: 'GET',
    credentials: 'include',
    headers: contextHeaders(),
  });
  if (!res.ok) {
    let message = `Download failed (${res.status})`;
    try {
      const err = (await res.json()) as { message?: string };
      if (err?.message) message = err.message;
    } catch {
      // ignore
    }
    throw new ApiClientError(res.status, 'DOWNLOAD_ERROR', message);
  }
  return res.blob();
}

export const dataManagementApi = {
  getOverview: () =>
    apiRequest<DataManagementOverview>('/data-management/overview'),

  downloadTemplateBlob: (
    entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING',
    format: 'XLSX' | 'JSON',
  ) =>
    fetchBlob(
      `/data-management/import-templates/${entityType}/download?format=${format}`,
    ),

  createImportJob: (input: {
    entityType: 'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING';
    duplicatePolicy?: 'SKIP' | 'UPDATE_PERMITTED' | 'CREATE_NEW';
    idempotencyKey?: string;
  }) =>
    apiRequest<DataImportJobItem>('/data-management/imports', {
      method: 'POST',
      body: input,
    }),

  uploadImportFile: async (jobId: string, file: File) => {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch(
      `${webEnv.apiUrl}/api/v1/data-management/imports/${encodeURIComponent(jobId)}/upload`,
      {
        method: 'POST',
        credentials: 'include',
        headers: contextHeaders(),
        body: formData,
      },
    );
    const json = (await res.json()) as {
      data?: {
        job: DataImportJobItem;
        detectedHeaders: string[];
        suggestedMapping: Record<string, string>;
        totalRows: number;
      };
      job?: DataImportJobItem;
      detectedHeaders?: string[];
      suggestedMapping?: Record<string, string>;
      totalRows?: number;
      message?: string;
    };
    if (!res.ok) {
      throw new ApiClientError(
        res.status,
        'UPLOAD_ERROR',
        json?.message ?? 'Failed to upload import file',
      );
    }
    return json.data ?? json;
  },

  updateColumnMapping: (
    jobId: string,
    columnMapping: Record<string, string>,
  ) =>
    apiRequest<DataImportJobItem>(
      `/data-management/imports/${encodeURIComponent(jobId)}/mapping`,
      {
        method: 'PUT',
        body: { columnMapping },
      },
    ),

  validateImport: (jobId: string) =>
    apiRequest<{ job: DataImportJobItem; summary: unknown }>(
      `/data-management/imports/${encodeURIComponent(jobId)}/validate`,
      { method: 'POST' },
    ),

  previewImport: (jobId: string) =>
    apiRequest<{
      job: DataImportJobItem;
      rows: Array<{
        id: string;
        rowNumber: number;
        action: string;
        status: string;
        naturalKey: string | null;
        errorMessage: string | null;
      }>;
      errors: Array<{
        id: string;
        rowNumber: number;
        severity: string;
        code: string;
        message: string;
      }>;
    }>(`/data-management/imports/${encodeURIComponent(jobId)}/preview`),

  confirmImport: (
    jobId: string,
    duplicatePolicy: 'SKIP' | 'UPDATE_PERMITTED' | 'CREATE_NEW',
  ) =>
    apiRequest<DataImportJobItem>(
      `/data-management/imports/${encodeURIComponent(jobId)}/confirm`,
      {
        method: 'POST',
        body: { confirm: true, duplicatePolicy },
      },
    ),

  cancelImport: (jobId: string) =>
    apiRequest<DataImportJobItem>(
      `/data-management/imports/${encodeURIComponent(jobId)}/cancel`,
      { method: 'POST' },
    ),

  downloadErrorReportBlob: (jobId: string) =>
    fetchBlob(
      `/data-management/imports/${encodeURIComponent(jobId)}/error-report`,
    ),

  listImports: () =>
    apiRequest<{ items: DataImportJobItem[]; total: number }>(
      '/data-management/imports',
    ),

  createExport: (input: {
    category: string;
    format: 'PDF' | 'XLSX' | 'JSON' | 'CSV';
    filters?: Record<string, unknown>;
  }) =>
    apiRequest<DataExportJobItem>('/data-management/exports', {
      method: 'POST',
      body: input,
    }),

  listExports: () =>
    apiRequest<{ items: DataExportJobItem[]; total: number }>(
      '/data-management/exports',
    ),

  downloadExportBlob: (jobId: string) =>
    fetchBlob(
      `/data-management/exports/${encodeURIComponent(jobId)}/download`,
    ),

  listMigrations: () =>
    apiRequest<DataImportJobItem[]>('/data-management/migrations'),

  createMigrationBatch: (input: {
    migrationScope:
      | 'CUSTOMERS'
      | 'PRODUCTS'
      | 'INVENTORY_OPENING'
      | 'HISTORICAL_INVOICES'
      | 'OPENING_BALANCES';
    sourceSystemName: string;
  }) =>
    apiRequest<DataImportJobItem>('/data-management/migrations', {
      method: 'POST',
      body: input,
    }),
};
