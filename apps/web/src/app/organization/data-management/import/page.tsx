'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, Loader2, Upload } from 'lucide-react';
import { useState } from 'react';
import { DataManagementNav } from '@/components/data-management/data-management-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import {
  DataImportJobItem,
  dataManagementApi,
} from '@/lib/data-management-api';
import { orgApi } from '@/lib/org-api';

function errMsg(e: unknown): string {
  if (e instanceof ApiClientError) return e.message;
  if (e instanceof Error) return e.message;
  return 'Operation failed';
}

export default function DataImportCenterPage() {
  const [entityType, setEntityType] = useState<
    'CUSTOMERS' | 'PRODUCTS' | 'INVENTORY_OPENING'
  >('CUSTOMERS');
  const [duplicatePolicy, setDuplicatePolicy] = useState<
    'SKIP' | 'UPDATE_PERMITTED' | 'CREATE_NEW'
  >('SKIP');
  const [file, setFile] = useState<File | null>(null);
  const [job, setJob] = useState<DataImportJobItem | null>(null);
  const [headers, setHeaders] = useState<string[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{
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
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });
  const ctx = ctxQuery.data;
  const hasPerm = (p: string) =>
    Boolean(ctx?.isOwner || ctx?.isSuperAdmin || ctx?.permissions.includes(p));

  const canCreate = hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_CREATE);
  const canValidate = hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VALIDATE);
  const canExecute = hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_EXECUTE);

  const handleDownloadTemplate = async (format: 'XLSX' | 'JSON') => {
    try {
      const blob = await dataManagementApi.downloadTemplateBlob(
        entityType,
        format,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `optica-${entityType.toLowerCase()}-template.${format.toLowerCase()}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({ type: 'error', message: errMsg(e) });
    }
  };

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Select an XLSX or JSON file first');
      const created = await dataManagementApi.createImportJob({
        entityType,
        duplicatePolicy,
      });
      return dataManagementApi.uploadImportFile(created.id, file);
    },
    onSuccess: (res) => {
      if (res.job) setJob(res.job);
      setHeaders(res.detectedHeaders ?? []);
      setMapping(res.suggestedMapping ?? {});
      setPreview(null);
      setFeedback({
        type: 'success',
        message: `Uploaded ${res.totalRows ?? 0} rows. Review column mapping and validate.`,
      });
    },
    onError: (e) => setFeedback({ type: 'error', message: errMsg(e) }),
  });

  const validateMutation = useMutation({
    mutationFn: async () => {
      if (!job) throw new Error('No active import job');
      await dataManagementApi.updateColumnMapping(job.id, mapping);
      const valRes = await dataManagementApi.validateImport(job.id);
      const prev = await dataManagementApi.previewImport(job.id);
      return { valRes, prev };
    },
    onSuccess: ({ valRes, prev }) => {
      setJob(valRes.job);
      setPreview({ rows: prev.rows, errors: prev.errors });
      setFeedback({
        type: 'success',
        message: 'Validation completed. Inspect preview before confirming import.',
      });
    },
    onError: (e) => setFeedback({ type: 'error', message: errMsg(e) }),
  });

  const confirmMutation = useMutation({
    mutationFn: () => {
      if (!job) throw new Error('No active import job');
      return dataManagementApi.confirmImport(job.id, duplicatePolicy);
    },
    onSuccess: (done) => {
      setJob(done);
      setFeedback({
        type: 'success',
        message: `Import ${done.status}: ${done.createdCount} created, ${done.updatedCount} updated, ${done.skippedCount} skipped, ${done.failedCount} failed.`,
      });
    },
    onError: (e) => setFeedback({ type: 'error', message: errMsg(e) }),
  });

  const handleDownloadErrors = async () => {
    if (!job) return;
    try {
      const blob = await dataManagementApi.downloadErrorReportBlob(job.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `import-errors-${job.id.slice(0, 8)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({ type: 'error', message: errMsg(e) });
    }
  };

  return (
    <WorkspaceShell
      title="Guided Import Center"
      subtitle="Download official templates, map legacy columns, validate duplicates, and execute safe batch imports"
    >
      <div className="space-y-6 p-6">
        <DataManagementNav />

        {feedback && (
          <div
            className={`rounded-lg border p-3 text-sm ${
              feedback.type === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-medium text-slate-900">
            1. Select Import Type & Download Official Template
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <select
              value={entityType}
              onChange={(e) => setEntityType(e.target.value as never)}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="CUSTOMERS">Customers (Module 04)</option>
              <option value="PRODUCTS">Products Catalogue (Module 05)</option>
              <option value="INVENTORY_OPENING">
                Inventory Opening Stock (Module 05)
              </option>
            </select>
            <button
              type="button"
              onClick={() => void handleDownloadTemplate('XLSX')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
            >
              <Download className="h-4 w-4" />
              Download XLSX Template
            </button>
            <button
              type="button"
              onClick={() => void handleDownloadTemplate('JSON')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-700"
            >
              <Download className="h-4 w-4" />
              Download JSON Template
            </button>
          </div>
        </div>

        {canCreate && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-900">
              2. Upload Existing XLSX or JSON File
            </h2>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <input
                type="file"
                accept=".xlsx,.json"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={uploadMutation.isPending || !file}
                onClick={() => uploadMutation.mutate()}
                className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {uploadMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Upload & Detect Columns
              </button>
            </div>
          </div>
        )}

        {job && headers.length > 0 && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-900">
              3. Map Columns & Validate ({job.status})
            </h2>
            <div className="mt-3 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {headers.map((h) => (
                <div key={h} className="flex items-center gap-2 text-sm">
                  <span className="w-36 truncate font-mono text-xs text-slate-600">
                    {h}
                  </span>
                  <input
                    type="text"
                    value={mapping[h] ?? ''}
                    placeholder="OPTICA field key"
                    onChange={(e) =>
                      setMapping((prev) => ({ ...prev, [h]: e.target.value }))
                    }
                    className="flex-1 rounded border border-slate-300 px-2.5 py-1 text-xs"
                  />
                </div>
              ))}
            </div>
            {canValidate && (
              <div className="mt-4">
                <button
                  type="button"
                  disabled={validateMutation.isPending}
                  onClick={() => validateMutation.mutate()}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Save Mapping & Validate
                </button>
              </div>
            )}
          </div>
        )}

        {job && preview && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-medium text-slate-900">
                4. Validation Preview & Duplicate Policy
              </h2>
              <button
                type="button"
                onClick={() => void handleDownloadErrors()}
                className="inline-flex items-center gap-1.5 rounded border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                <Download className="h-3.5 w-3.5" />
                Download Error Report (XLSX)
              </button>
            </div>

            <div className="mt-3 grid gap-3 text-xs sm:grid-cols-5">
              <div className="rounded bg-slate-50 p-2.5">
                Total: <strong>{job.totalRows}</strong>
              </div>
              <div className="rounded bg-emerald-50 p-2.5 text-emerald-800">
                Valid New: <strong>{job.validRows}</strong>
              </div>
              <div className="rounded bg-amber-50 p-2.5 text-amber-800">
                Duplicates: <strong>{job.duplicateRows}</strong>
              </div>
              <div className="rounded bg-rose-50 p-2.5 text-rose-800">
                Rejected: <strong>{job.rejectedRows}</strong>
              </div>
              <div className="rounded bg-slate-50 p-2.5">
                Created/Upd/Skip:{' '}
                <strong>
                  {job.createdCount}/{job.updatedCount}/{job.skippedCount}
                </strong>
              </div>
            </div>

            {canExecute && job.status === 'VALIDATED' && (
              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-200 pt-4">
                <select
                  value={duplicatePolicy}
                  onChange={(e) => setDuplicatePolicy(e.target.value as never)}
                  className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
                >
                  <option value="SKIP">Duplicate Policy: SKIP (Default)</option>
                  <option value="UPDATE_PERMITTED">
                    Duplicate Policy: UPDATE PERMITTED FIELDS
                  </option>
                </select>
                <button
                  type="button"
                  disabled={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate()}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                >
                  Confirm & Execute Import
                </button>
              </div>
            )}

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-3">Row</th>
                    <th className="py-2 pr-3">Action</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Key</th>
                    <th className="py-2 pr-3">Notes / Error</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {preview.rows.slice(0, 25).map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 pr-3">{r.rowNumber}</td>
                      <td className="py-2 pr-3 font-medium">{r.action}</td>
                      <td className="py-2 pr-3">{r.status}</td>
                      <td className="py-2 pr-3 font-mono">{r.naturalKey ?? '—'}</td>
                      <td className="py-2 pr-3 text-rose-700">{r.errorMessage ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
