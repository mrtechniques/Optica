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

export default function BranchComparisonAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'branches', preset],
    queryFn: () => analyticsApi.getBranches({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Branch & Consolidated Analytics"
      subtitle="Multi-branch performance comparison (inter-branch transfers excluded)"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Branches' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="BRANCHES" exportTitle="Branch Comparison" />

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Branch</th>
              <th className="py-2 pr-3 text-right">Sales #</th>
              <th className="py-2 pr-3 text-right">Sales Amount</th>
              <th className="py-2 pr-3 text-right">Inventory Value</th>
              <th className="py-2 pr-3 text-right">Appointments</th>
              <th className="py-2 text-right">Spectacle Orders</th>
            </tr>
          </thead>
          <tbody>
            {(d?.branches ?? []).map((b) => (
              <tr key={b.branchId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{b.code} - {b.name}</td>
                <td className="py-2 pr-3 text-right">{b.salesCount}</td>
                <td className="py-2 pr-3 text-right">{formatInr(b.salesAmount)}</td>
                <td className="py-2 pr-3 text-right">{formatInr(b.inventoryValuation)}</td>
                <td className="py-2 pr-3 text-right">{b.appointmentsCount}</td>
                <td className="py-2 text-right">{b.spectacleOrdersCount}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
