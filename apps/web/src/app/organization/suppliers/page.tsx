'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { SUPPLIER_STATUSES, SUPPLIER_TYPES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { orgApi } from '@/lib/org-api';
import { suppliersApi } from '@/lib/procurement-api';

const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700',
  INACTIVE: 'bg-slate-100 text-slate-600',
  BLOCKED: 'bg-rose-50 text-rose-700',
};

export default function SuppliersPage() {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [supplierType, setSupplierType] = useState('');
  const [page, setPage] = useState(1);

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });

  const { data: summary } = useQuery({
    queryKey: ['suppliers', 'summary'],
    queryFn: () => suppliersApi.getSummary(),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['suppliers', 'list', search, status, supplierType, page],
    queryFn: () =>
      suppliersApi.list({
        q: search.trim() || undefined,
        status: status || undefined,
        supplierType: supplierType || undefined,
        page,
        limit: 20,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canCreate =
    context?.isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_CREATE);

  return (
    <WorkspaceShell
      title="Suppliers & Vendors"
      subtitle="Manage optical frame houses, lens manufacturers, contact lens distributors, vendor SKU mappings, and payable balances."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Suppliers' },
      ]}
      actions={
        canCreate ? (
          <Link
            href="/organization/suppliers/new"
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white shadow-sm hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Supplier
          </Link>
        ) : null
      }
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="mb-5 grid gap-4 sm:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Total Suppliers</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {summary?.totalSuppliers ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Active</div>
          <div className="mt-1 text-2xl font-bold text-emerald-700">
            {summary?.activeSuppliers ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Blocked</div>
          <div className="mt-1 text-2xl font-bold text-rose-700">
            {summary?.blockedSuppliers ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Open Purchase Orders</div>
          <div className="mt-1 text-2xl font-bold text-teal-800">
            {summary?.openPurchaseOrders ?? 0}
          </div>
        </div>
      </div>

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
            placeholder="Search supplier code, name, GSTIN, phone..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm"
          />
        </div>
        <select
          value={supplierType}
          onChange={(e) => {
            setSupplierType(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All types</option>
          {SUPPLIER_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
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
          <option value="">All status</option>
          {SUPPLIER_STATUSES.map((s) => (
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
                <th className="px-4 py-3">Supplier</th>
                <th className="px-4 py-3">Type &amp; Contact</th>
                <th className="px-4 py-3">GSTIN</th>
                <th className="px-4 py-3">Recorded Invoices</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading suppliers...
                  </td>
                </tr>
              ) : (data?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No suppliers match your filters.
                  </td>
                </tr>
              ) : (
                data?.items.map((s) => (
                  <tr key={s.id}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/organization/suppliers/${s.id}`}
                        className="font-medium text-slate-900 hover:text-teal-700"
                      >
                        {s.supplierName}
                      </Link>
                      <div className="font-mono text-xs text-slate-500">
                        {s.supplierCode}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{s.supplierType}</div>
                      <div>
                        {s.primaryContactName ?? s.email ?? s.phone ?? '—'}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {s.gstin ?? 'Unregistered'}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-800">
                      ₹{s.outstandingSummary?.recordedInvoiceTotal ?? '0.00'} (
                      {s.outstandingSummary?.recordedInvoiceCount ?? 0})
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          STATUS_STYLE[s.status] ?? 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        href={`/organization/suppliers/${s.id}`}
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
