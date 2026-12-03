'use client';

import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, CalendarClock, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function LowStockAlertsPage() {
  const [branchId, setBranchId] = useState('');

  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const { data: lowStock, isLoading: loadingLow } = useQuery({
    queryKey: ['inventory', 'low-stock', branchId],
    queryFn: () => inventoryApi.listLowStock(branchId || undefined),
  });

  const { data: expiring, isLoading: loadingExp } = useQuery({
    queryKey: ['inventory', 'expiring', branchId],
    queryFn: () =>
      inventoryApi.listExpiring({
        branchId: branchId || undefined,
        expiringWithinDays: 30,
      }),
  });

  return (
    <WorkspaceShell
      title="Low Stock & Expiry Alerts"
      subtitle="SKUs at or below reorder threshold, out-of-stock items, and batches expiring within 30 days."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Low Stock Alerts' },
      ]}
      actions={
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
      }
    >
      <div className="space-y-6">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-200 bg-amber-50/50 px-5 py-3.5">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Low Stock &amp; Out-of-Stock SKUs ({lowStock?.meta.total ?? 0})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Product / SKU</th>
                  <th className="px-4 py-3">Available</th>
                  <th className="px-4 py-3">Reorder Level</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingLow ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-teal-700" />
                    </td>
                  </tr>
                ) : (lowStock?.items.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                      All monitored SKUs are above reorder level.
                    </td>
                  </tr>
                ) : (
                  lowStock?.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3 text-xs font-medium text-slate-800">
                        {item.branch.name}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {item.variant.product.name}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          {item.variant.sku}
                        </div>
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {item.availableQuantity}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {item.reorderLevel} (Min {item.minimumStock})
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            item.stockStatus === 'OUT_OF_STOCK'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {item.stockStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center gap-2 border-b border-slate-200 bg-rose-50/40 px-5 py-3.5">
            <CalendarClock className="h-4 w-4 text-rose-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Expiring &amp; Expired Lots ({expiring?.meta.total ?? 0})
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Batch #</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Product / SKU</th>
                  <th className="px-4 py-3">Qty Available</th>
                  <th className="px-4 py-3">Expiry Date</th>
                  <th className="px-4 py-3">Condition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingExp ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin text-teal-700" />
                    </td>
                  </tr>
                ) : (expiring?.items.length ?? 0) === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                      No batches expiring within 30 days.
                    </td>
                  </tr>
                ) : (
                  expiring?.items.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                        {b.batchNumber}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {b.branch.name}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {b.variant.product.name}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          {b.variant.sku}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-900">
                        {b.quantityAvailable}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {b.expiryDate
                          ? new Date(b.expiryDate).toLocaleDateString()
                          : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            b.computedStatus === 'EXPIRED'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {b.computedStatus}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </WorkspaceShell>
  );
}
