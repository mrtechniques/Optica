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

export default function ExecutiveAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');

  const query = useQuery({
    queryKey: ['analytics', 'executive', preset],
    queryFn: () => analyticsApi.getExecutive({ preset }),
  });

  const d = query.data;

  return (
    <WorkspaceShell
      title="Executive Analytics"
      subtitle="Consolidated optical retail, clinic, inventory & accounting intelligence"
      breadcrumbs={[{ label: 'Analytics' }]}
    >
      <AnalyticsNav />
      <DatePresetBar
        preset={preset}
        onPresetChange={setPreset}
        exportCategory="SALES"
        exportTitle="Executive Sales Summary"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Accounting Revenue (Posted)</div>
          <div className="text-xl font-semibold mt-1">
            {formatInr(d?.financialKpis.accountingRevenue ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Net Profit: {formatInr(d?.financialKpis.netProfit)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">POS Sales Turnover</div>
          <div className="text-xl font-semibold mt-1">
            {formatInr(d?.salesKpis.grossSales ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {d?.salesKpis.salesCount ?? 0} orders · AOV {formatInr(d?.salesKpis.averageOrderValue ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Inventory Valuation (WAC)</div>
          <div className="text-xl font-semibold mt-1">
            {formatInr(d?.inventoryKpis.totalValuation ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {d?.inventoryKpis.totalUnits ?? 0} units · {d?.inventoryKpis.lowStockCount ?? 0} low stock
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Clinic &amp; Spectacle Orders</div>
          <div className="text-xl font-semibold mt-1">
            {d?.clinicKpis.totalAppointments ?? 0} Appts · {d?.spectacleOrderKpis.totalOrders ?? 0} Orders
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Ready: {d?.spectacleOrderKpis.readyForCollectionCount ?? 0} · At Lab: {d?.spectacleOrderKpis.atLaboratoryCount ?? 0}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
        <SimpleBarChart
          title="Daily Sales Trend (INR)"
          items={(d?.visualizations.salesTrend ?? []).map((x) => ({
            label: x.date,
            value: x.amount,
          }))}
        />
        <SimpleBarChart
          title="Sales by Product Type (INR)"
          items={(d?.visualizations.salesByProductType ?? []).map((x) => ({
            label: x.productType,
            value: x.revenue,
          }))}
        />
        <SimpleBarChart
          title="Branch Sales Comparison (INR)"
          items={(d?.visualizations.branchComparison ?? []).map((x) => ({
            label: x.name,
            value: x.salesAmount,
          }))}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Recent Sales</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Sale #</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(d?.recentActivity.recentSales ?? []).map((s) => (
                <tr key={s.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{s.saleNumber}</td>
                  <td className="py-2 pr-3">{s.status}</td>
                  <td className="py-2 text-right">{formatInr(s.grandTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Recent Payments</h3>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Payment #</th>
                <th className="py-2 pr-3">Method</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(d?.recentActivity.recentPayments ?? []).map((p) => (
                <tr key={p.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium">{p.paymentNumber}</td>
                  <td className="py-2 pr-3">{p.paymentMethod}</td>
                  <td className="py-2 text-right">{formatInr(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
