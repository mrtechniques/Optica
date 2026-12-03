'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeftRight,
  Boxes,
  CalendarClock,
  IndianRupee,
  Loader2,
  ScrollText,
  SlidersHorizontal,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function InventoryDashboardPage() {
  const [branchId, setBranchId] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });

  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const selectedBranchId = branchId || context?.activeBranchId || '';

  const { data: summary, isLoading, error } = useQuery({
    queryKey: ['inventory', 'summary', selectedBranchId],
    queryFn: () => inventoryApi.getSummary(selectedBranchId || undefined),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canAdjust =
    context?.isOwner ||
    permissions.has('inventory.adjust') ||
    permissions.has('inventory.write');
  const canViewValuation =
    context?.isOwner || permissions.has('inventory.view_valuation');

  return (
    <WorkspaceShell
      title="Optical Inventory Control"
      subtitle="Branch-level stock visibility, batch expiry tracking, weighted-average valuation, adjustments, and multi-branch transfers."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory' },
      ]}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedBranchId}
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
            href="/organization/inventory/stock"
            className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            Manage Stock
          </Link>
        </div>
      }
    >
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">Tracked SKUs</div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {isLoading ? (
              <Loader2 className="h-5 w-5 animate-spin text-teal-700" />
            ) : (
              summary?.totalSkus ?? 0
            )}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {summary?.totalUnits ?? '0'} total units on hand
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="text-xs font-medium text-slate-500">
            Weighted Valuation
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">
            {canViewValuation ? `₹${summary?.totalValuation ?? '0.00'}` : 'Restricted'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Weighted Average Cost (WAC)
          </div>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/40 p-5 shadow-sm">
          <div className="text-xs font-medium text-amber-800">
            Low / Out of Stock
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-900">
            {(summary?.lowStockCount ?? 0) + (summary?.outOfStockCount ?? 0)}
          </div>
          <div className="mt-1 text-xs text-amber-700">
            {summary?.lowStockCount ?? 0} low • {summary?.outOfStockCount ?? 0}{' '}
            out of stock
          </div>
        </div>

        <div className="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 shadow-sm">
          <div className="text-xs font-medium text-rose-800">
            Expiring / Expired Lots
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-900">
            {summary?.expiringBatchesCount ?? 0}
          </div>
          <div className="mt-1 text-xs text-rose-700">
            Within 30 days or already expired
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/organization/inventory/stock"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
        >
          <Boxes className="h-5 w-5 text-teal-700" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Branch Stock &amp; Opening Balance
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Inspect available, reserved, and on-hand stock per SKU and record
            opening stock.
          </p>
        </Link>

        {canAdjust ? (
          <Link
            href="/organization/inventory/adjustments"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
          >
            <SlidersHorizontal className="h-5 w-5 text-teal-700" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Stock Adjustments
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Cycle counts, damage write-offs, expiry removals, and reason-logged
              corrections.
            </p>
          </Link>
        ) : null}

        <Link
          href="/organization/inventory/movements"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
        >
          <ScrollText className="h-5 w-5 text-teal-700" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Immutable Movement Ledger
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Full append-only audit trail of every stock change across branches.
          </p>
        </Link>

        <Link
          href="/organization/inventory/transfers"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
        >
          <ArrowLeftRight className="h-5 w-5 text-teal-700" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Branch Stock Transfers
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Create, approve, dispatch, and receive stock between authorized
            branches.
          </p>
        </Link>

        <Link
          href="/organization/inventory/batches"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
        >
          <CalendarClock className="h-5 w-5 text-teal-700" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Batch &amp; Expiry Tracking
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Lot control for contact lenses, solutions, and eye care consumables.
          </p>
        </Link>

        <Link
          href="/organization/inventory/low-stock"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
        >
          <AlertTriangle className="h-5 w-5 text-amber-600" />
          <h2 className="mt-3 text-sm font-semibold text-slate-900">
            Low Stock &amp; Expiry Alerts
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Replenishment watchlist and expiring batch alerts.
          </p>
        </Link>

        {canViewValuation ? (
          <Link
            href="/organization/inventory/valuation"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition hover:border-teal-300"
          >
            <IndianRupee className="h-5 w-5 text-teal-700" />
            <h2 className="mt-3 text-sm font-semibold text-slate-900">
              Inventory Valuation
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Branch-wise and organization-wide Weighted Average Cost summary.
            </p>
          </Link>
        ) : null}
      </div>
    </WorkspaceShell>
  );
}
