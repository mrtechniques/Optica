'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  AnalyticsNav,
  DatePresetBar,
  SimpleBarChart,
} from '@/components/analytics/analytics-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { analyticsApi } from '@/lib/analytics-api';

export default function ClinicAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'clinic', preset],
    queryFn: () => analyticsApi.getClinic({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Clinic Analytics"
      subtitle="Aggregate appointment volume, completion & walk-in statistics"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Clinic' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="CLINIC" exportTitle="Clinic Activity" />

      {d?.summary.privacyNotice ? (
        <div className="mb-4 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {d.summary.privacyNotice}
        </div>
      ) : null}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Appointments</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.totalAppointments ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Completed</div>
          <div className="text-lg font-semibold text-emerald-700 mt-1">
            {d?.summary.completedAppointments ?? 0} ({d?.summary.completionRatePct ?? 0}%)
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Walk-In Queue</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.walkInQueueCount ?? 0}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Encounters</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.encountersCount ?? 0}</div>
        </div>
      </div>

      <SimpleBarChart
        title="Daily Appointment Trend"
        items={(d?.dailyTrend ?? []).map((x) => ({ label: x.date, value: x.appointments }))}
      />
    </WorkspaceShell>
  );
}
