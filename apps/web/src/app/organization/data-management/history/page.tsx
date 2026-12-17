'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { DataManagementNav } from '@/components/data-management/data-management-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { dataManagementApi } from '@/lib/data-management-api';
import { orgApi } from '@/lib/org-api';

export default function DataJobHistoryPage() {
  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });
  const ctx = ctxQuery.data;
  const hasPerm = (p: string) =>
    Boolean(ctx?.isOwner || ctx?.isSuperAdmin || ctx?.permissions.includes(p));

  const importsQuery = useQuery({
    queryKey: ['data-management-imports'],
    queryFn: dataManagementApi.listImports,
    enabled: hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_IMPORT_VIEW),
  });

  const exportsQuery = useQuery({
    queryKey: ['data-management-exports'],
    queryFn: dataManagementApi.listExports,
    enabled: hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_EXPORT_VIEW),
  });

  const downloadBlob = async (blobPromise: Promise<Blob>, name: string) => {
    const blob = await blobPromise;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <WorkspaceShell
      title="Data Operations Job History"
      subtitle="Audit trail of import batches, export runs, success/failure counts, and downloadable reports"
    >
      <div className="space-y-6 p-6">
        <DataManagementNav />

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-medium text-slate-900">
            Import Jobs ({importsQuery.data?.total ?? 0})
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Entity</th>
                  <th className="py-2 pr-4">File</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Created / Upd / Skip / Fail</th>
                  <th className="py-2 pr-4">Report</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(importsQuery.data?.items ?? []).map((imp) => (
                  <tr key={imp.id}>
                    <td className="py-2.5 pr-4 font-medium">{imp.entityType}</td>
                    <td className="py-2.5 pr-4 text-xs">
                      {imp.sourceFileName ?? '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-xs">{imp.status}</td>
                    <td className="py-2.5 pr-4 text-xs">
                      {imp.createdCount} / {imp.updatedCount} / {imp.skippedCount}{' '}
                      / {imp.failedCount}
                    </td>
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() =>
                          void downloadBlob(
                            dataManagementApi.downloadErrorReportBlob(imp.id),
                            `import-errors-${imp.id.slice(0, 8)}.xlsx`,
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Errors
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-medium text-slate-900">
            Export Jobs ({exportsQuery.data?.total ?? 0})
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="py-2 pr-4">Category</th>
                  <th className="py-2 pr-4">Format</th>
                  <th className="py-2 pr-4">Rows</th>
                  <th className="py-2 pr-4">Status</th>
                  <th className="py-2 pr-4">Download</th>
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
                      {exp.status === 'COMPLETED' && (
                        <button
                          type="button"
                          onClick={() =>
                            void downloadBlob(
                              dataManagementApi.downloadExportBlob(exp.id),
                              exp.outputFileName ??
                                `export.${exp.format.toLowerCase()}`,
                            )
                          }
                          className="inline-flex items-center gap-1 rounded border border-slate-300 px-2 py-1 text-xs"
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
