'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { DataManagementNav } from '@/components/data-management/data-management-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { ApiClientError } from '@/lib/api-client';
import { dataManagementApi } from '@/lib/data-management-api';
import { orgApi } from '@/lib/org-api';

export default function HistoricalMigrationCenterPage() {
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<
    | 'CUSTOMERS'
    | 'PRODUCTS'
    | 'INVENTORY_OPENING'
    | 'HISTORICAL_INVOICES'
    | 'OPENING_BALANCES'
  >('CUSTOMERS');
  const [sourceSystemName, setSourceSystemName] = useState('');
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

  const canView = hasPerm(OPTICA_PERMISSIONS.DATA_MANAGEMENT_MIGRATION_VIEW);
  const canExecute = hasPerm(
    OPTICA_PERMISSIONS.DATA_MANAGEMENT_MIGRATION_EXECUTE,
  );

  const migrationsQuery = useQuery({
    queryKey: ['data-management-migrations'],
    queryFn: dataManagementApi.listMigrations,
    enabled: canView,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      dataManagementApi.createMigrationBatch({
        migrationScope: scope,
        sourceSystemName: sourceSystemName.trim(),
      }),
    onSuccess: (batch) => {
      setSourceSystemName('');
      setFeedback({
        type: 'success',
        message: `Migration batch ${batch.id} staged for ${batch.migrationScope}.`,
      });
      void queryClient.invalidateQueries({
        queryKey: ['data-management-migrations'],
      });
    },
    onError: (e) =>
      setFeedback({
        type: 'error',
        message: e instanceof ApiClientError ? e.message : 'Migration failed',
      }),
  });

  return (
    <WorkspaceShell
      title="Controlled Historical Migration Center"
      subtitle="Separate legacy migration batches protecting live sales, cash/bank movements, and accounting periods"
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

        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          Historical sales invoices and accounting opening balances are guarded
          against live sales/cash/bank voucher creation. Historical customer,
          product, and opening stock batches use controlled Module 04/05 workflows.
        </div>

        {canExecute && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-900">
              Stage Historical Migration Batch
            </h2>
            <div className="mt-3 grid gap-3 md:grid-cols-3">
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as never)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CUSTOMERS">Historical Customers</option>
                <option value="PRODUCTS">Historical Products</option>
                <option value="INVENTORY_OPENING">Opening Stock</option>
                <option value="HISTORICAL_INVOICES">
                  Historical Invoice References (Guarded)
                </option>
                <option value="OPENING_BALANCES">
                  Opening Ledger Balances (Guarded)
                </option>
              </select>
              <input
                type="text"
                placeholder="Legacy Source System (e.g. Tally, Legacy POS)"
                value={sourceSystemName}
                onChange={(e) => setSourceSystemName(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              <button
                type="button"
                disabled={createMutation.isPending || !sourceSystemName.trim()}
                onClick={() => createMutation.mutate()}
                className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
              >
                Create Migration Batch
              </button>
            </div>
          </div>
        )}

        {canView && (
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-base font-medium text-slate-900">
              Historical Migration Batches
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Scope</th>
                    <th className="py-2 pr-4">Source System</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2 pr-4">Created / Failed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(migrationsQuery.data ?? []).map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-medium">
                        {m.migrationScope ?? m.entityType}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {m.sourceSystemName ?? '—'}
                      </td>
                      <td className="py-2.5 pr-4 text-xs">{m.status}</td>
                      <td className="py-2.5 pr-4 text-xs">
                        {m.createdCount} / {m.failedCount}
                      </td>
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
