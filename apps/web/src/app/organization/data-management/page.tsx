'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { DataManagementNav } from '@/components/data-management/data-management-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { dataManagementApi } from '@/lib/data-management-api';
import { orgApi } from '@/lib/org-api';

export default function DataManagementOverviewPage() {
  const ctxQuery = useQuery({
    queryKey: ['tenant-context'],
    queryFn: orgApi.getContext,
  });
  const ctx = ctxQuery.data;
  const canView = Boolean(
    ctx?.isOwner ||
      ctx?.isSuperAdmin ||
      ctx?.permissions.includes(OPTICA_PERMISSIONS.DATA_MANAGEMENT_VIEW),
  );

  const overviewQuery = useQuery({
    queryKey: ['data-management-overview'],
    queryFn: dataManagementApi.getOverview,
    enabled: canView,
  });

  const data = overviewQuery.data;

  return (
    <WorkspaceShell
      title="Data Import, Export & Migration"
      subtitle="Guided spreadsheet/JSON imports, multi-format business exports, and controlled historical migration"
    >
      <div className="space-y-6 p-6">
        <DataManagementNav />

        {!canView && !ctxQuery.isLoading ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            You do not have permission to view Data Management.
          </div>
        ) : (
          <>
            {data && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Total / Completed Imports</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">
                    {data.imports.total} / {data.imports.completed}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Active / Failed Imports</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">
                    {data.imports.active} / {data.imports.failed}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Total / Completed Exports</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-900">
                    {data.exports.total} / {data.exports.completed}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Quick Actions</p>
                  <div className="mt-2 flex gap-2">
                    <Link
                      href="/organization/data-management/import"
                      className="rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white"
                    >
                      New Import
                    </Link>
                    <Link
                      href="/organization/data-management/export"
                      className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700"
                    >
                      New Export
                    </Link>
                  </div>
                </div>
              </div>
            )}

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-medium text-slate-900">
                  Recent Import Jobs
                </h2>
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {(data?.recentImports ?? []).map((imp) => (
                    <li key={imp.id} className="flex items-center justify-between py-2">
                      <span>
                        <strong>{imp.entityType}</strong> · {imp.sourceFileName ?? 'Pending upload'}
                      </span>
                      <span className="text-xs font-medium text-slate-600">{imp.status}</span>
                    </li>
                  ))}
                  {(data?.recentImports ?? []).length === 0 && (
                    <li className="py-4 text-xs text-slate-500">No import jobs yet.</li>
                  )}
                </ul>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-base font-medium text-slate-900">
                  Recent Export Jobs
                </h2>
                <ul className="mt-3 divide-y divide-slate-100 text-sm">
                  {(data?.recentExports ?? []).map((exp) => (
                    <li key={exp.id} className="flex items-center justify-between py-2">
                      <span>
                        <strong>{exp.category}</strong> ({exp.format}) · {exp.rowCount} rows
                      </span>
                      <span className="text-xs font-medium text-slate-600">{exp.status}</span>
                    </li>
                  ))}
                  {(data?.recentExports ?? []).length === 0 && (
                    <li className="py-4 text-xs text-slate-500">No export jobs yet.</li>
                  )}
                </ul>
              </div>
            </div>
          </>
        )}
      </div>
    </WorkspaceShell>
  );
}
