'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function CashFlowPage() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const query = useQuery({
    queryKey: ['accounting', 'cash-flow', fromDate, toDate],
    queryFn: () =>
      accountingApi.getCashFlow({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });

  const s = query.data?.summary;

  return (
    <WorkspaceShell
      title="Cash Flow Statement"
      subtitle="Cash & Bank inflows and outflows"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Reports', href: '/organization/accounting/reports' },
        { label: 'Cash Flow' },
      ]}
    >
      <AccountingNav />

      <div className="flex gap-3 mb-4">
        <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
        <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Cash/Bank Inflow</div>
          <div className="text-xl font-semibold text-emerald-700 mt-1">{formatInr(s?.totalInflow ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Cash/Bank Outflow</div>
          <div className="text-xl font-semibold text-rose-600 mt-1">{formatInr(s?.totalOutflow ?? 0)}</div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Net Cash Flow</div>
          <div className="text-xl font-semibold mt-1">{formatInr(s?.netCashFlow ?? 0)}</div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Voucher #</th>
              <th className="py-2 pr-3">Account</th>
              <th className="py-2 pr-3">Narration</th>
              <th className="py-2 pr-3 text-right">Inflow</th>
              <th className="py-2 text-right">Outflow</th>
            </tr>
          </thead>
          <tbody>
            {(query.data?.entries ?? []).map((e) => (
              <tr key={e.id} className="border-b border-slate-100">
                <td className="py-2 pr-3">{String(e.voucherDate).slice(0, 10)}</td>
                <td className="py-2 pr-3 font-medium">{e.voucherNumber}</td>
                <td className="py-2 pr-3">{e.ledgerCode} - {e.ledgerName}</td>
                <td className="py-2 pr-3">{e.narration ?? '-'}</td>
                <td className="py-2 pr-3 text-right">{e.inflow > 0 ? formatInr(e.inflow) : '-'}</td>
                <td className="py-2 text-right">{e.outflow > 0 ? formatInr(e.outflow) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
