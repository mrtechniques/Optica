'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  DatePresetBar,
  formatInr,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function ProcurementAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'procurement', preset],
    queryFn: () => analyticsApi.getProcurement({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Procurement & Supplier Analytics"
      subtitle="Purchase orders, GRNs, recognized supplier invoices & returns"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Procurement' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="PROCUREMENT" exportTitle="Procurement Summary" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Recognized Invoices</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.recognizedPurchaseInvoices ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Billed Amount</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.totalBilledAmount ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Input GST</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.totalInputTax ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Purchase Returns</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.purchaseReturnsAmount ?? 0)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">Top Suppliers by Billed Amount</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Supplier</th>
              <th className="py-2 pr-3 text-right">Invoices</th>
              <th className="py-2 text-right">Total Billed</th>
            </tr>
          </thead>
          <tbody>
            {(d?.topSuppliers ?? []).map((s) => (
              <tr key={s.supplierId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{s.supplierName}</td>
                <td className="py-2 pr-3 text-right">{s.invoiceCount}</td>
                <td className="py-2 text-right font-semibold">{formatInr(s.totalAmount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
