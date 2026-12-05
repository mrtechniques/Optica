'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function ProfitLossPage() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const query = useQuery({
    queryKey: ['accounting', 'profit-loss', fromDate, toDate],
    queryFn: () =>
      accountingApi.getProfitAndLoss({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });

  const data = query.data;

  return (
    <WorkspaceShell
      title="Profit & Loss Statement"
      subtitle="Income, expenses & net profit/loss"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Reports', href: '/organization/accounting/reports' },
        { label: 'Profit & Loss' },
      ]}
    >
      <AccountingNav />

      <div className="flex gap-3 mb-4">
        <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
        <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Income</h3>
          <table className="w-full text-xs">
            <tbody>
              {(data?.income ?? []).map((r) => (
                <tr key={r.code} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{r.code}</td>
                  <td className="py-2 pr-3">{r.name}</td>
                  <td className="py-2 text-right font-medium">{formatInr(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold">
                <td colSpan={2} className="py-2">Total Income</td>
                <td className="py-2 text-right">{formatInr(data?.totals.totalIncome ?? 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Expenses</h3>
          <table className="w-full text-xs">
            <tbody>
              {(data?.expenses ?? []).map((r) => (
                <tr key={r.code} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{r.code}</td>
                  <td className="py-2 pr-3">{r.name}</td>
                  <td className="py-2 text-right font-medium">{formatInr(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold">
                <td colSpan={2} className="py-2">Total Expenses</td>
                <td className="py-2 text-right">{formatInr(data?.totals.totalExpense ?? 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-slate-900 text-white p-4 flex items-center justify-between">
        <span className="text-sm font-medium">Net Profit / (Loss)</span>
        <span className="text-xl font-semibold">{formatInr(data?.totals.netProfit ?? 0)}</span>
      </div>
    </WorkspaceShell>
  );
}
