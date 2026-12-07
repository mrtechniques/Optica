'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  DatePresetBar,
  SimpleBarChart,
  formatInr,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function InventoryAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'inventory', preset],
    queryFn: () => analyticsApi.getInventory({ preset }),
  });
  const d = query.data;
  const a = d?.ageingBuckets;

  return (
    <WorkspaceShell
      title="Inventory Analytics"
      subtitle="WAC valuation, stock ageing, movements & low-stock alerts"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Inventory' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="INVENTORY" exportTitle="Inventory Valuation" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Valuation (WAC)</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.totalValuation ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Units on Hand</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.totalUnits ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Low / Out of Stock</div>
          <div className="text-lg font-semibold text-amber-700 mt-1">
            {d?.summary.lowStockCount ?? 0} / {d?.summary.outOfStockCount ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Expiring / Expired</div>
          <div className="text-lg font-semibold text-rose-600 mt-1">
            {d?.summary.expiringCount ?? 0} / {d?.summary.expiredCount ?? 0}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <SimpleBarChart
          title="Stock Ageing Valuation (INR)"
          items={
            a
              ? [
                  { label: '0–30 days', value: a.d0_30 },
                  { label: '31–60 days', value: a.d31_60 },
                  { label: '61–90 days', value: a.d61_90 },
                  { label: '91–180 days', value: a.d91_180 },
                  { label: '181–365 days', value: a.d181_365 },
                  { label: '365+ days', value: a.d365Plus },
                ]
              : []
          }
        />
        <SimpleBarChart
          title="Branch Inventory Valuation"
          items={(d?.byBranch ?? []).map((b) => ({ label: b.branchName, value: b.valuation }))}
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">Low Stock Items</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">SKU</th>
              <th className="py-2 pr-3">Product</th>
              <th className="py-2 pr-3">Branch</th>
              <th className="py-2 pr-3 text-right">Available</th>
              <th className="py-2 text-right">Reorder Level</th>
            </tr>
          </thead>
          <tbody>
            {(d?.lowStockItems ?? []).map((item, idx) => (
              <tr key={idx} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-mono">{item.sku}</td>
                <td className="py-2 pr-3">{item.productName}</td>
                <td className="py-2 pr-3">{item.branchName}</td>
                <td className="py-2 pr-3 text-right text-amber-700 font-semibold">{item.availableQuantity}</td>
                <td className="py-2 text-right">{item.reorderLevel}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
