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

export default function CustomerAnalyticsPage() {
  const [preset, setPreset] = useState('LAST_30_DAYS');
  const query = useQuery({
    queryKey: ['analytics', 'customers', preset],
    queryFn: () => analyticsApi.getCustomers({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Customer & CRM Analytics"
      subtitle="Retention, repeat purchases, family accounts & marketing consent"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Customers' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="CUSTOMERS" exportTitle="Customer Analytics" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total / New Customers</div>
          <div className="text-lg font-semibold mt-1">
            {d?.summary.totalCustomers ?? 0} / +{d?.summary.newCustomersInPeriod ?? 0}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Repeat Purchase Rate</div>
          <div className="text-lg font-semibold mt-1">{d?.summary.repeatPurchaseRatePct ?? 0}%</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Avg Customer Spend</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.averageCustomerSpend ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Outstanding Receivables</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.outstandingReceivables ?? 0)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-2">Communication Consent Breakdown</h3>
        <div className="grid grid-cols-3 gap-4 text-xs">
          <div>OPTED_IN: <strong>{d?.consentSummary.OPTED_IN ?? 0}</strong></div>
          <div>NOT_GIVEN: <strong>{d?.consentSummary.NOT_GIVEN ?? 0}</strong></div>
          <div>OPTED_OUT: <strong>{d?.consentSummary.OPTED_OUT ?? 0}</strong></div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
