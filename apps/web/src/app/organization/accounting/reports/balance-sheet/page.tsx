'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function BalanceSheetPage() {
  const [toDate, setToDate] = useState('');

  const query = useQuery({
    queryKey: ['accounting', 'balance-sheet', toDate],
    queryFn: () => accountingApi.getBalanceSheet({ toDate: toDate || undefined }),
  });

  const data = query.data;

  return (
    <WorkspaceShell
      title="Balance Sheet"
      subtitle="Statement of Assets, Liabilities & Equity"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Reports', href: '/organization/accounting/reports' },
        { label: 'Balance Sheet' },
      ]}
    >
      <AccountingNav />

      <div className="flex items-center gap-4 mb-4">
        <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
        {data?.totals ? (
          <span
            className={`text-xs font-semibold ${
              data.totals.isBalanced ? 'text-emerald-700' : 'text-rose-600'
            }`}
          >
            {data.totals.isBalanced ? 'Assets = Liabilities + Equity' : 'Unbalanced'}
          </span>
        ) : null}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">Assets</h3>
          <table className="w-full text-xs">
            <tbody>
              {(data?.assets ?? []).map((r) => (
                <tr key={r.code} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{r.code}</td>
                  <td className="py-2 pr-3">{r.name}</td>
                  <td className="py-2 text-right font-medium">{formatInr(r.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold">
                <td colSpan={2} className="py-2">Total Assets</td>
                <td className="py-2 text-right">{formatInr(data?.totals.totalAssets ?? 0)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
          <div>
            <h3 className="text-sm font-semibold mb-2">Liabilities</h3>
            <table className="w-full text-xs">
              <tbody>
                {(data?.liabilities ?? []).map((r) => (
                  <tr key={r.code} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-mono">{r.code}</td>
                    <td className="py-2 pr-3">{r.name}</td>
                    <td className="py-2 text-right font-medium">{formatInr(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div>
            <h3 className="text-sm font-semibold mb-2">Equity &amp; Current Profit</h3>
            <table className="w-full text-xs">
              <tbody>
                {(data?.equity ?? []).map((r) => (
                  <tr key={r.code} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-mono">{r.code}</td>
                    <td className="py-2 pr-3">{r.name}</td>
                    <td className="py-2 text-right font-medium">{formatInr(r.amount)}</td>
                  </tr>
                ))}
                <tr className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">-</td>
                  <td className="py-2 pr-3">Current Period Net Profit</td>
                  <td className="py-2 text-right font-medium">
                    {formatInr(data?.currentPeriodProfit ?? 0)}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold">
                  <td colSpan={2} className="py-2">Total Liabilities + Equity</td>
                  <td className="py-2 text-right">
                    {formatInr(data?.totals.totalLiabilitiesAndEquity ?? 0)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
