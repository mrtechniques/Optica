'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function GeneralLedgerPage() {
  const [ledgerId, setLedgerId] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const accountsQuery = useQuery({
    queryKey: ['accounting', 'accounts'],
    queryFn: () => accountingApi.listAccounts(),
  });

  const statementQuery = useQuery({
    queryKey: ['accounting', 'ledger-statement', ledgerId, fromDate, toDate],
    queryFn: () =>
      accountingApi.getLedgerStatement(ledgerId, {
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
      }),
    enabled: Boolean(ledgerId),
  });

  return (
    <WorkspaceShell
      title="General Ledger"
      subtitle="Chronological ledger statement with running balance"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'General Ledger' }]}
    >
      <AccountingNav />

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap gap-3">
          <Select
            value={ledgerId}
            onChange={(e) => setLedgerId(e.target.value)}
            className="w-72"
          >
            <option value="">Select a ledger account...</option>
            {(accountsQuery.data ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} - {a.name}
              </option>
            ))}
          </Select>
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
        </div>

        {statementQuery.data ? (
          <>
            <div className="flex flex-wrap gap-6 rounded bg-slate-50 p-3 text-xs">
              <div>
                Total Debit: <strong>{formatInr(statementQuery.data.totals.totalDebit)}</strong>
              </div>
              <div>
                Total Credit: <strong>{formatInr(statementQuery.data.totals.totalCredit)}</strong>
              </div>
              <div>
                Closing Balance: <strong>{formatInr(statementQuery.data.totals.closingBalance)}</strong>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-slate-500">
                    <th className="py-2 pr-3">Date</th>
                    <th className="py-2 pr-3">Voucher #</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">Narration</th>
                    <th className="py-2 pr-3 text-right">Debit</th>
                    <th className="py-2 pr-3 text-right">Credit</th>
                    <th className="py-2 text-right">Running Bal</th>
                  </tr>
                </thead>
                <tbody>
                  {statementQuery.data.entries.map((e) => (
                    <tr key={e.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3">{String(e.voucherDate).slice(0, 10)}</td>
                      <td className="py-2 pr-3 font-medium">
                        <Link
                          href={`/organization/accounting/vouchers/${e.voucherId}`}
                          className="text-[#0f2942] hover:underline"
                        >
                          {e.voucherNumber}
                        </Link>
                      </td>
                      <td className="py-2 pr-3">{e.voucherType}</td>
                      <td className="py-2 pr-3">{e.narration ?? '-'}</td>
                      <td className="py-2 pr-3 text-right">{e.debitAmount > 0 ? formatInr(e.debitAmount) : '-'}</td>
                      <td className="py-2 pr-3 text-right">{e.creditAmount > 0 ? formatInr(e.creditAmount) : '-'}</td>
                      <td className="py-2 text-right font-medium">{formatInr(e.runningBalance)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div className="py-8 text-center text-xs text-slate-400">
            Select a ledger account to view its statement.
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
