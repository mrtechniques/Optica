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

export default function FinancialAnalyticsPage() {
  const [preset, setPreset] = useState('THIS_FY');
  const query = useQuery({
    queryKey: ['analytics', 'finance', preset],
    queryFn: () => analyticsApi.getFinance({ preset }),
  });
  const d = query.data;

  return (
    <WorkspaceShell
      title="Financial Analytics"
      subtitle="Sourced strictly from Module 10 posted accounting vouchers"
      breadcrumbs={[{ label: 'Analytics', href: '/organization/analytics' }, { label: 'Finance' }]}
    >
      <AnalyticsNav />
      <DatePresetBar preset={preset} onPresetChange={setPreset} exportCategory="FINANCE" exportTitle="Financial Summary" />

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Accounting Revenue</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.accountingRevenue ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Operating Expenses</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.operatingExpenses)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Net Profit</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.netProfit)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Net GST Payable</div>
          <div className="text-lg font-semibold mt-1">{formatInr(d?.summary.netGstPayable ?? 0)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs space-y-1.5">
        <div>Source of Truth: <strong>{d?.sourceOfTruth ?? 'MODULE_10_POSTED_ACCOUNTING_VOUCHERS'}</strong></div>
        <div>Receivables Total: <strong>{formatInr(d?.summary.receivablesTotal ?? 0)}</strong></div>
        <div>Payables Total: <strong>{formatInr(d?.summary.payablesTotal ?? 0)}</strong></div>
        <div>Output GST: <strong>{formatInr(d?.gst.output.totalTax ?? 0)}</strong> · Input ITC: <strong>{formatInr(d?.gst.input.totalTax ?? 0)}</strong></div>
      </div>
    </WorkspaceShell>
  );
}
