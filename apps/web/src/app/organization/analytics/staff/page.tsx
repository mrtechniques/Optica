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

export default function StaffAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'staff', preset],
    queryFn: () => analyticsApi.getStaff({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Staff Activity Analytics"
      subtitle="Recorded transactions & clinical appointments by staff member"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Staff' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="STAFF" exportTitle="Staff Activity" />

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Staff Member</th>
              <th className="py-2 pr-3 text-right">Sales Transactions</th>
              <th className="py-2 pr-3 text-right">Appointments Handled</th>
              {d?.includePerformanceMetrics ? (
                <>
                  <th className="py-2 pr-3 text-right">Sales Total</th>
                  <th className="py-2 text-right">Avg Ticket</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {(d?.staff ?? []).map((s) => (
              <tr key={s.userId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{s.staffName}</td>
                <td className="py-2 pr-3 text-right">{s.salesTransactionsCount}</td>
                <td className="py-2 pr-3 text-right">{s.appointmentsHandled}</td>
                {d?.includePerformanceMetrics ? (
                  <>
                    <td className="py-2 pr-3 text-right">{formatInr(s.salesTotal)}</td>
                    <td className="py-2 text-right">{formatInr(s.averageTransactionValue)}</td>
                  </>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
