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

export default function SalesAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'sales', preset],
    queryFn: () => analyticsApi.getSales({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Sales Analytics"
      subtitle="Revenue, product performance, payment methods & returns"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Sales' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="SALES" exportTitle="Sales Analytics" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Gross Sales</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.grossSales ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Net After Returns</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.netSalesAfterReturns ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Avg Order Value</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.averageOrderValue ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Discounts / Returns</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.totalDiscount ?? 0)}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <SimpleBarChart
          title="Payment Method Distribution"
          items={(d?.byPaymentMethod ?? []).map((p) => ({ label: p.paymentMethod, value: p.amount }))}
        />
        <SimpleBarChart
          title="Sales by Optical Product Type"
          items={(d?.byProductType ?? []).map((p) => ({ label: p.productType, value: p.revenue }))}
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">Top Selling Products (Historical Snapshot)</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Product</th>
              <th className="py-2 pr-3">SKU</th>
              <th className="py-2 pr-3 text-right">Qty</th>
              <th className="py-2 text-right">Revenue</th>
            </tr>
          </thead>
          <tbody>
            {(d?.topProducts ?? []).map((p) => (
              <tr key={p.productId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{p.name}</td>
                <td className="py-2 pr-3 font-mono">{p.sku ?? '-'}</td>
                <td className="py-2 pr-3 text-right">{p.quantity}</td>
                <td className="py-2 text-right font-semibold">{formatInr(p.revenue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
