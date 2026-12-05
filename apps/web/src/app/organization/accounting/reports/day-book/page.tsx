'use client';

import { VOUCHER_TYPES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function DayBookPage() {
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [voucherType, setVoucherType] = useState('');

  const query = useQuery({
    queryKey: ['accounting', 'day-book', fromDate, toDate, voucherType],
    queryFn: () =>
      accountingApi.getDayBook({
        fromDate: fromDate || undefined,
        toDate: toDate || undefined,
        voucherType: voucherType || undefined,
      }),
  });

  return (
    <WorkspaceShell
      title="Day Book"
      subtitle="Chronological register of posted accounting vouchers"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Reports', href: '/organization/accounting/reports' },
        { label: 'Day Book' },
      ]}
    >
      <AccountingNav />

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap gap-3">
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-40" />
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-40" />
          <Select value={voucherType} onChange={(e) => setVoucherType(e.target.value)} className="w-44">
            <option value="">All Voucher Types</option>
            {VOUCHER_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </Select>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Voucher #</th>
              <th className="py-2 pr-3">Type</th>
              <th className="py-2 pr-3">Narration</th>
              <th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {(query.data ?? []).map((v) => (
              <tr key={v.id} className="border-b border-slate-100">
                <td className="py-2 pr-3">{String(v.voucherDate).slice(0, 10)}</td>
                <td className="py-2 pr-3 font-medium">
                  <Link
                    href={`/organization/accounting/vouchers/${v.id}`}
                    className="text-[#0f2942] hover:underline"
                  >
                    {v.voucherNumber}
                  </Link>
                </td>
                <td className="py-2 pr-3">{v.voucherType}</td>
                <td className="py-2 pr-3">{v.narration ?? '-'}</td>
                <td className="py-2 text-right font-medium">{formatInr(v.totalDebit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
