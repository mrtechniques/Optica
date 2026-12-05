'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function TrialBalancePage() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const query = useQuery({
    queryKey: ['accounting', 'trial-balance', fromDate, toDate],
    queryFn: () =>
      accountingApi.getTrialBalance({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
  });

  const rows = query.data?.rows ?? [];
  const totals = query.data?.totals;

  return (
    <WorkspaceShell
      title="Trial Balance"
      subtitle="Balanced summary of all active ledger accounts"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Reports', href: '/organization/accounting/reports' },
        { label: 'Trial Balance' },
      ]}
    >
      <AccountingNav />

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
          {totals ? (
            <span
              className={`text-xs font-semibold ${totals.isBalanced ? 'text-emerald-700' : 'text-rose-600'}`}
            >
              {totals.isBalanced ? 'Balanced' : 'Out of Balance'}
            </span>
          ) : null}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Code</th>
                <th className="py-2 pr-3">Ledger</th>
                <th className="py-2 pr-3">Group</th>
                <th className="py-2 pr-3 text-right">Period Debit</th>
                <th className="py-2 pr-3 text-right">Period Credit</th>
                <th className="py-2 pr-3 text-right">Closing Debit</th>
                <th className="py-2 text-right">Closing Credit</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.ledgerAccountId} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-mono">{r.code}</td>
                  <td className="py-2 pr-3 font-medium">{r.name}</td>
                  <td className="py-2 pr-3">{r.groupName}</td>
                  <td className="py-2 pr-3 text-right">{formatInr(r.periodDebit)}</td>
                  <td className="py-2 pr-3 text-right">{formatInr(r.periodCredit)}</td>
                  <td className="py-2 pr-3 text-right font-medium">
                    {r.closingDebit > 0 ? formatInr(r.closingDebit) : '-'}
                  </td>
                  <td className="py-2 text-right font-medium">
                    {r.closingCredit > 0 ? formatInr(r.closingCredit) : '-'}
                  </td>
                </tr>
              ))}
            </tbody>
            {totals ? (
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold">
                  <td colSpan={5} className="py-2 pr-3">Totals</td>
                  <td className="py-2 pr-3 text-right">{formatInr(totals.closingDebit)}</td>
                  <td className="py-2 text-right">{formatInr(totals.closingCredit)}</td>
                </tr>
              </tfoot>
            ) : null}
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
