'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { TRANSFER_STATUSES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftRight, Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-slate-100 text-slate-700',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-700',
  APPROVED: 'bg-sky-50 text-sky-700',
  DISPATCHED: 'bg-indigo-50 text-indigo-700',
  PARTIALLY_RECEIVED: 'bg-teal-50 text-teal-800',
  RECEIVED: 'bg-emerald-50 text-emerald-700',
  CANCELLED: 'bg-rose-50 text-rose-700',
};

export default function InventoryTransfersPage() {
  const [status, setStatus] = useState('');
  const [branchId, setBranchId] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ['inventory', 'transfers', status, branchId],
    queryFn: () =>
      inventoryApi.listTransfers({
        status: status || undefined,
        branchId: branchId || undefined,
        limit: 50,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canCreate =
    context?.isOwner ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_CREATE) ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER);

  return (
    <WorkspaceShell
      title="Branch Stock Transfers"
      subtitle="Inter-branch optical stock requisitions, approvals, dispatches, and destination receipts."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Transfers' },
      ]}
      actions={
        canCreate ? (
          <Link
            href="/organization/inventory/transfers/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Transfer
          </Link>
        ) : null
      }
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
        <select
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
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
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {TRANSFER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Transfer #</th>
                <th className="px-4 py-3">Route</th>
                <th className="px-4 py-3">Lines</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading transfers...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No stock transfers found.
                  </td>
                </tr>
              ) : (
                data?.items.map((t) => (
                  <tr key={t.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {t.transferNumber}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <span className="font-medium">{t.sourceBranch.name}</span>
                      <ArrowLeftRight className="mx-1.5 inline h-3 w-3 text-slate-400" />
                      <span className="font-medium">
                        {t.destinationBranch.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {t._count?.items ?? t.items?.length ?? 0} SKU(s)
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          STATUS_BADGE[t.status] ?? 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(t.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/organization/inventory/transfers/${t.id}`}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
