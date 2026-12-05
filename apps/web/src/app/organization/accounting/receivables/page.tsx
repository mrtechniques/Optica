'use client';

import { useQuery } from '@tanstack/react-query';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function ReceivablesAgingPage() {
  const query = useQuery({
    queryKey: ['accounting', 'receivables-aging'],
    queryFn: () => accountingApi.getReceivablesAging(),
  });

  const b = query.data?.buckets;

  return (
    <WorkspaceShell
      title="Accounts Receivable Aging"
      subtitle="Outstanding customer balances bucketed by age"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Receivables' }]}
    >
      <AccountingNav />

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">0–30 Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d0_30 ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">31–60 Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d31_60 ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">61–90 Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d61_90 ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3">
          <div className="text-xs text-slate-500">90+ Days</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.d90Plus ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-900 text-white p-3">
          <div className="text-xs text-slate-300">Total Receivable</div>
          <div className="text-base font-semibold mt-1">{formatInr(b?.total ?? 0)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Sale #</th>
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Customer</th>
              <th className="py-2 pr-3">Branch</th>
              <th className="py-2 pr-3 text-right">Age (Days)</th>
              <th className="py-2 text-right">Balance Due</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.items ?? []).map((item) => (
              <tr key={item.saleId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">{item.saleNumber}</td>
                <td className="py-2 pr-3">{String(item.saleDate).slice(0, 10)}</td>
                <td className="py-2 pr-3">{item.customerName}</td>
                <td className="py-2 pr-3">{item.branchName}</td>
                <td className="py-2 pr-3 text-right">{item.ageDays}</td>
                <td className="py-2 text-right font-semibold">{formatInr(item.balanceDue)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
