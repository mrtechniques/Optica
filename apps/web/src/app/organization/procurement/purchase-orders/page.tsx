'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { PO_STATUSES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { orgApi } from '@/lib/org-api';
import { procurementApi } from '@/lib/procurement-api';

export default function PurchaseOrdersPage() {
  const [search, setSearch] = useState('');
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['procurement', 'pos', search, branchId, status, page],
    queryFn: () =>
      procurementApi.listPurchaseOrders({
        q: search.trim() || undefined,
        branchId: branchId || undefined,
        status: status || undefined,
        page,
        limit: 20,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canCreate =
    context?.isOwner ||
    permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_PO);

  return (
    <WorkspaceShell
      title="Purchase Orders"
      subtitle="Branch-scoped optical purchase requisitions, approval status, and goods delivery progress."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'Purchase Orders' },
      ]}
      actions={
        canCreate ? (
          <Link
            href="/organization/procurement/purchase-orders/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Purchase Order
          </Link>
        ) : null
      }
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-3">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search PO number or supplier..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm"
          />
        </div>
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
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          {PO_STATUSES.map((s) => (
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
                <th className="px-4 py-3">PO #</th>
                <th className="px-4 py-3">Supplier &amp; Branch</th>
                <th className="px-4 py-3">Order Date</th>
                <th className="px-4 py-3">Items / GRNs</th>
                <th className="px-4 py-3">Grand Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading purchase orders...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No purchase orders match these filters.
                  </td>
                </tr>
              ) : (
                data?.items.map((po) => (
                  <tr key={po.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      <Link
                        href={`/organization/procurement/purchase-orders/${po.id}`}
                        className="text-teal-800 hover:underline"
                      >
                        {po.purchaseOrderNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-900">
                        {po.supplier.supplierName}
                      </div>
                      <div className="text-slate-500">{po.branch.name}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {new Date(po.orderDate).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {po._count?.items ?? 0} lines •{' '}
                      {po._count?.goodsReceivedNotes ?? 0} GRNs
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      ₹{po.grandTotal}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {po.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/organization/procurement/purchase-orders/${po.id}`}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        View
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
