'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { PURCHASE_RETURN_STATUSES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { orgApi } from '@/lib/org-api';
import { procurementApi } from '@/lib/procurement-api';

export default function PurchaseReturnsPage() {
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data, isLoading, error } = useQuery({
    queryKey: ['procurement', 'returns', branchId, status],
    queryFn: () =>
      procurementApi.listReturns({
        branchId: branchId || undefined,
        status: status || undefined,
        limit: 50,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canCreate =
    context?.isOwner ||
    permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_RETURN);

  return (
    <WorkspaceShell
      title="Purchase Returns"
      subtitle="Return defective, damaged, expired, or excess stock to suppliers with controlled inventory deduction on dispatch."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'Returns' },
      ]}
      actions={
        canCreate ? (
          <Link
            href="/organization/procurement/returns/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Purchase Return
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
          {PURCHASE_RETURN_STATUSES.map((s) => (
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
                <th className="px-4 py-3">Return #</th>
                <th className="px-4 py-3">Supplier &amp; Branch</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading returns...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No purchase returns found.
                  </td>
                </tr>
              ) : (
                data?.items.map((r) => (
                  <tr key={r.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-teal-800">
                      <Link
                        href={`/organization/procurement/returns/${r.id}`}
                        className="hover:underline"
                      >
                        {r.returnNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-900">
                        {r.supplier.supplierName}
                      </div>
                      <div className="text-slate-500">{r.branch.name}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.reason}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      ₹{r.totalAmount}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/organization/procurement/returns/${r.id}`}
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
