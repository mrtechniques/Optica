'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DocumentsNav } from '@/components/documents/documents-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { documentsApi } from '@/lib/documents-api';
import { orgApi } from '@/lib/org-api';

function formatBytes(val: string | number | null | undefined): string {
  const n = Number(val ?? 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let size = n;
  while (size >= 1024 && idx < units.length - 1) {
    size /= 1024;
    idx++;
  }
  return `${size.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export default function DocumentsStorageOperationsPage() {
  const queryClient = useQueryClient();
  const [selectedReportId, setSelectedReportId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });
  const ctx = ctxQuery.data;
  const hasPerm = (p: string) =>
    Boolean(ctx?.isOwner || ctx?.isSuperAdmin || ctx?.permissions.includes(p));

  const canViewDocs = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_VIEW);
  const canViewRecon = hasPerm(OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_VIEW);
  const canManageRecon = hasPerm(
    OPTICA_PERMISSIONS.DOCUMENTS_RECONCILIATION_MANAGE,
  );

  const overviewQuery = useQuery({
    queryKey: ['documents-overview'],
    queryFn: documentsApi.getOverview,
    enabled: canViewDocs,
  });

  const reportsQuery = useQuery({
    queryKey: ['document-reconciliation-reports'],
    queryFn: documentsApi.listReconciliationReports,
    enabled: canViewRecon,
  });

  const issuesQuery = useQuery({
    queryKey: ['document-reconciliation-issues', selectedReportId],
    queryFn: () => documentsApi.listReconciliationIssues(selectedReportId!),
    enabled: Boolean(selectedReportId) && canViewRecon,
  });

  const triggerMutation = useMutation({
    mutationFn: documentsApi.triggerReconciliation,
    onSuccess: () => {
      setFeedback('Storage reconciliation completed.');
      void queryClient.invalidateQueries({
        queryKey: ['document-reconciliation-reports'],
      });
    },
    onError: (err) => {
      setFeedback(
        err instanceof ApiClientError ? err.message : 'Reconciliation failed',
      );
    },
  });

  const overview = overviewQuery.data;

  return (
    <WorkspaceShell
      title="Storage Utilization & Reconciliation"
      subtitle="Tenant quota usage, available capacity, pending scans, and sanitized reconciliation incidents"
    >
      <div className="space-y-6 p-6">
        <DocumentsNav />

        {feedback && (
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">
            {feedback}
          </div>
        )}

        {overview && (
          <div className="grid gap-4 md:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Used / Reserved</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">
                {formatBytes(overview.storage.usedBytes)} /{' '}
                {formatBytes(overview.storage.reservedBytes)}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Quota Limit / Available</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">
                {overview.storage.isUnlimited
                  ? 'Unlimited'
                  : `${formatBytes(overview.storage.maxBytes)} (${formatBytes(overview.storage.availableBytes)} free)`}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Pending Scans / Uploads</p>
              <p className="mt-1 text-lg font-semibold text-slate-900">
                {overview.counts.pendingScan} /{' '}
                {overview.counts.pendingUploadSessions}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">Purge Automation</p>
              <p className="mt-1 text-sm font-medium text-slate-800">
                {overview.health.purgeExecutionEnabled ? 'Enabled' : 'Disabled'} ·{' '}
                {overview.counts.purgeTasksActive} active tasks
              </p>
            </div>
          </div>
        )}

        {canViewRecon && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-slate-900">
                Reconciliation Reports
              </h2>
              {canManageRecon && (
                <button
                  type="button"
                  disabled={triggerMutation.isPending}
                  onClick={() => triggerMutation.mutate()}
                  className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  Run Reconciliation
                </button>
              )}
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Started</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Objects / Docs</th>
                    <th className="py-2 pr-4">Issues</th>
                    <th className="py-2 pr-4">Quota Drift</th>
                    <th className="py-2 pr-4">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(reportsQuery.data?.items ?? []).map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 pr-4 text-xs text-slate-600">
                        {new Date(r.startedAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-4 text-xs font-medium">{r.status}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {r.totalObjectsScanned} / {r.totalDocumentsScanned}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{r.issuesFoundCount}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {r.quotaDriftDetected ? 'YES' : 'No'}
                      </td>
                      <td className="py-2.5 pr-4">
                        <button
                          type="button"
                          onClick={() => setSelectedReportId(r.id)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                        >
                          View Issues
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selectedReportId && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-sm font-medium text-slate-900">
                  Sanitized Incidents for Report {selectedReportId}
                </h3>
                {(issuesQuery.data?.items ?? []).length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500">
                    No incidents reported.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-1 text-xs text-slate-700">
                    {(issuesQuery.data?.items ?? []).map((issue) => (
                      <li key={issue.id}>
                        <strong>[{issue.severity}] {issue.category}</strong>:{' '}
                        {issue.description}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
