'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  DatePresetBar,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function SpectacleAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'spectacles', preset],
    queryFn: () => analyticsApi.getSpectacleOrders({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Spectacle & Laboratory Analytics"
      subtitle="Order pipeline, lab turnaround, QC failures & remakes"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Spectacles & Labs' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="SPECTACLE_ORDERS" exportTitle="Spectacle Lab Performance" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Orders</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.totalOrders ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Delivered / Ready</div>
          <div className="text-lg font-semibold mt-1">
            {d?.summary.deliveredCount ?? 0} / {d?.summary.readyForCollectionCount ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">QC Failures / Remakes</div>
          <div className="text-lg font-semibold text-rose-600 mt-1">
            {d?.summary.qcFailuresCount ?? 0} / {d?.summary.remakesCount ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Avg Completion (Days)</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.avgOrderCompletionDays ?? 0}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">Outsourced Laboratory Performance</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Laboratory</th>
              <th className="py-2 pr-3 text-right">Lab Orders</th>
              <th className="py-2 pr-3 text-right">Rejected Items</th>
              <th className="py-2 text-right">Avg Turnaround (Days)</th>
            </tr>
          </thead>
          <tbody>
            {(d?.byLaboratory ?? []).map((l) => (
              <tr key={l.labId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{l.labName}</td>
                <td className="py-2 pr-3 text-right">{l.ordersCount}</td>
                <td className="py-2 pr-3 text-right">{l.rejectedItems}</td>
                <td className="py-2 text-right">{l.avgTurnaroundDays}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
