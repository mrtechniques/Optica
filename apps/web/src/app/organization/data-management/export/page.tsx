'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { DataManagementNav } from '@/components/data-management/data-management-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { dataManagementApi } from '@/lib/data-management-api';
import { orgApi } from '@/lib/org-api';

export default function DataExportCenterPage() {
  const queryClient = useQueryClient();
  const [category, setCategory] = useState('CUSTOMERS');
  const [format, setFormat] = useState<'XLSX' | 'PDF' | 'JSON' | 'CSV'>('XLSX');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [status, setStatus] = useState('');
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

  const canCreate = hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_CREATE);
  const canDownload = hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_DOWNLOAD);

  const exportsQuery = useQuery({
    queryKey: ['data-management-exports'],
    queryFn: dataManagementApi.listExports,
    enabled: hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_VIEW),
  });

  const exportMutation = useMutation({
    mutationFn: () =>
      dataManagementApi.createExport({
        category,
        format,
        filters: {
          ...(dateFrom ? { dateFrom } : {}),
          ...(dateTo ? { dateTo } : {}),
          ...(status ? { status } : {}),
        },
      }),
    onSuccess: (created) => {
      setFeedback({
        type: 'success',
        message: `Exported ${created.rowCount} rows to ${created.format}.`,
      });
      void queryClient.invalidateQueries({ queryKey: ['data-management-exports'] });
    },
    onError: (e) =>
      setFeedback({
        type: 'error',
        message: e instanceof ApiClientError ? e.message : 'Export failed',
      }),
  });

  const handleDownload = async (jobId: string, fileName: string | null) => {
    try {
      const blob = await dataManagementApi.downloadExportBlob(jobId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName ?? `export-${jobId.slice(0, 8)}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setFeedback({
        type: 'error',
        message: e instanceof ApiClientError ? e.message : 'Download failed',
      });
    }
  };

  return (
    <WorkspaceShell
      title="Export Center"
      subtitle="Permission-aware, filtered exports in PDF, Excel (XLSX), JSON, and CSV"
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

        {canCreate && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-900">
              Generate New Export
            </h2>
            <div className="mt-3 grid gap-3 md:grid-cols-5">
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CUSTOMERS">Customers (Module 04)</option>
                <option value="PRODUCTS_INVENTORY">
                  Products & Inventory (Module 05)
                </option>
                <option value="SUPPLIERS">Suppliers (Module 06)</option>
                <option value="SALES">Sales Invoices (Module 07)</option>
                <option value="PROCUREMENT">Procurement POs (Module 06)</option>
                <option value="ACCOUNTING">Accounting Ledger (Module 10)</option>
                <option value="CLINIC">Clinic Appointments (Module 08)</option>
                <option value="SPECTACLE_ORDERS">
                  Spectacle Orders (Module 09)
                </option>
                <option value="LOYALTY">Loyalty Accounts (Module 17)</option>
                <option value="REPORTS_ANALYTICS">
                  Data Ops Summary (Module 12/20)
                </option>
                <option value="DOCUMENTS_METADATA">
                  Documents Metadata (Module 19)
                </option>
              </select>
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value as never)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="XLSX">Excel (XLSX)</option>
                <option value="PDF">PDF Report</option>
                <option value="JSON">JSON</option>
                <option value="CSV">CSV</option>
              </select>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={exportMutation.isPending}
                onClick={() => exportMutation.mutate()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                {exportMutation.isPending && (
                  <Loader2 className="h-4 w-4 animate-spin" />
                )}
                Generate Export
              </button>
            </div>
            <div className="mt-2">
              <input
                type="text"
                placeholder="Optional status filter (e.g. ACTIVE, ISSUED)"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>
        )}

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-medium text-slate-900">
            Generated Exports
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Format</th>
                  <th className="py-2 pr-4">Rows</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(exportsQuery.data?.items ?? []).map((exp) => (
                  <tr key={exp.id}>
                    <td className="py-2.5 pr-4 font-medium">{exp.category}</td>
                    <td className="py-2.5 pr-4 text-xs">{exp.format}</td>
                    <td className="py-2.5 pr-4 text-xs">{exp.rowCount}</td>
                    <td className="py-2.5 pr-4 text-xs">{exp.status}</td>
                    <td className="py-2.5 pr-4">
                      {exp.status === 'COMPLETED' && canDownload && (
                        <button
                          type="button"
                          onClick={() =>
                            void handleDownload(exp.id, exp.outputFileName)
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
