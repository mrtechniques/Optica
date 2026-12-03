'use client';

import { MOVEMENT_TYPES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function InventoryMovementsPage() {
  const [branchId, setBranchId] = useState('');
  const [movementType, setMovementType] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: [
      'inventory',
      'movements',
      branchId,
      movementType,
      dateFrom,
      dateTo,
      page,
    ],
    queryFn: () =>
      inventoryApi.listMovements({
        branchId: branchId || undefined,
        movementType: movementType || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        page,
        limit: 25,
      }),
  });

  return (
    <WorkspaceShell
      title="Inventory Movement Ledger"
      subtitle="Append-only immutable audit log of every stock receipt, adjustment, transfer, and batch allocation."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Movements' },
      ]}
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        <select
          value={branchId}
          onChange={(e) => {
            setBranchId(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Authorized Branches</option>
          {(orgBranches?.branches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select
          value={movementType}
          onChange={(e) => {
            setMovementType(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All movement types</option>
          {MOVEMENT_TYPES.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <input
          type="date"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
        />

        <input
          type="date"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
        />
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Product / SKU</th>
                <th className="px-4 py-3">Movement</th>
                <th className="px-4 py-3">Delta</th>
                <th className="px-4 py-3">Before → After</th>
                <th className="px-4 py-3">Reason / Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading ledger...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No inventory movements recorded yet.
                  </td>
                </tr>
              ) : (
                data?.items.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(m.occurredAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-700">
                      {m.branch.code}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-xs font-medium text-slate-900">
                        {m.variant.product.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {m.variant.sku}
                        {m.batch ? ` • Lot ${m.batch.batchNumber}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800">
                      {m.movementType}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-xs font-semibold ${
                        Number(m.quantityChange) >= 0
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {Number(m.quantityChange) >= 0
                        ? `+${m.quantityChange}`
                        : m.quantityChange}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {m.quantityBefore} → {m.quantityAfter}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{m.reason}</div>
                      {m.referenceNumber ? (
                        <div className="font-mono text-[11px] text-slate-400">
                          {m.referenceNumber}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {data && data.meta.totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
            <span>
              Page {data.meta.page} of {data.meta.totalPages} ({data.meta.total}{' '}
              entries)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= data.meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-medium disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
