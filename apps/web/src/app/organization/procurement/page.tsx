'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ClipboardCheck,
  FileSpreadsheet,
  Loader2,
  PackageCheck,
  RotateCcw,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { orgApi } from '@/lib/org-api';
import { procurementApi } from '@/lib/procurement-api';

export default function ProcurementDashboardPage() {
  const [branchId, setBranchId] = useState('');

  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ['procurement', 'dashboard', branchId],
    queryFn: () => procurementApi.getDashboard(branchId || undefined),
  });

  return (
    <WorkspaceShell
      title="Procurement Workspace"
      subtitle="Live purchase order pipeline, goods receipt inspections, vendor returns, and supplier invoice records."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement' },
      ]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={branchId}
            onChange={(e) => setBranchId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="">All Authorized Branches</option>
            {(orgBranches?.branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
          <Link
            href="/organization/procurement/purchase-orders/new"
            className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            New Purchase Order
          </Link>
        </div>
      }
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Active Suppliers</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-teal-700" />
            ) : (
              data?.activeSuppliersCount ?? 0
            )}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
          <div className="text-xs text-amber-800">POs Pending Approval</div>
          <div className="mt-1 text-2xl font-bold text-amber-900">
            {data?.pendingApprovalPos ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-4 shadow-sm">
          <div className="text-xs text-sky-800">Approved Awaiting Delivery</div>
          <div className="mt-1 text-2xl font-bold text-sky-900">
            {data?.approvedPosAwaitingDelivery ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-4 shadow-sm">
          <div className="text-xs text-teal-800">Partially Received POs</div>
          <div className="mt-1 text-2xl font-bold text-teal-900">
            {data?.partiallyReceivedPos ?? 0}
          </div>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-xs text-slate-500">Unverified / Disputed Invoices</div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {data?.pendingSupplierInvoicesCount ?? 0}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <Link
          href="/organization/suppliers"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300"
        >
          <Truck className="h-5 w-5 text-teal-700" />
          <div className="mt-2 text-sm font-semibold text-slate-900">Suppliers</div>
          <div className="text-xs text-slate-500">Vendor master &amp; SKUs</div>
        </Link>
        <Link
          href="/organization/procurement/purchase-orders"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300"
        >
          <ShoppingBag className="h-5 w-5 text-teal-700" />
          <div className="mt-2 text-sm font-semibold text-slate-900">
            Purchase Orders
          </div>
          <div className="text-xs text-slate-500">Drafts, approvals &amp; close</div>
        </Link>
        <Link
          href="/organization/procurement/grn"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300"
        >
          <PackageCheck className="h-5 w-5 text-teal-700" />
          <div className="mt-2 text-sm font-semibold text-slate-900">
            Goods Receipts (GRN)
          </div>
          <div className="text-xs text-slate-500">
            Inspect &amp; post accepted stock
          </div>
        </Link>
        <Link
          href="/organization/procurement/returns"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300"
        >
          <RotateCcw className="h-5 w-5 text-teal-700" />
          <div className="mt-2 text-sm font-semibold text-slate-900">
            Purchase Returns
          </div>
          <div className="text-xs text-slate-500">
            Approve &amp; dispatch vendor returns
          </div>
        </Link>
        <Link
          href="/organization/procurement/invoices"
          className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm hover:border-teal-300"
        >
          <FileSpreadsheet className="h-5 w-5 text-teal-700" />
          <div className="mt-2 text-sm font-semibold text-slate-900">
            Supplier Invoices
          </div>
          <div className="text-xs text-slate-500">
            Record, verify &amp; accounting feed
          </div>
        </Link>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Purchase Orders
            </h2>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {(data?.recentOrders ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No purchase orders recorded yet.
              </div>
            ) : (
              data?.recentOrders.map((po) => (
                <div key={po.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <Link
                      href={`/organization/procurement/purchase-orders/${po.id}`}
                      className="font-mono font-medium text-teal-800 hover:underline"
                    >
                      {po.purchaseOrderNumber}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {po.supplier.supplierName} • {po.branch.code}
                    </div>
                  </div>
                  <div className="text-right text-xs">
                    <div className="font-semibold text-slate-900">
                      ₹{po.grandTotal}
                    </div>
                    <div className="text-slate-500">{po.status}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-2">
            <PackageCheck className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Recent Goods Received Notes
            </h2>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-sm">
            {(data?.recentGrns ?? []).length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                No GRNs recorded yet.
              </div>
            ) : (
              data?.recentGrns.map((grn) => (
                <div key={grn.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <Link
                      href={`/organization/procurement/grn/${grn.id}`}
                      className="font-mono font-medium text-teal-800 hover:underline"
                    >
                      {grn.grnNumber}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {grn.supplier.supplierName} • PO{' '}
                      {grn.purchaseOrder.purchaseOrderNumber}
                    </div>
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {grn.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
