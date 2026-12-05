'use client';

import { VOUCHER_STATUSES, VOUCHER_TYPES } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

export default function VouchersListPage() {
  const [voucherType, setVoucherType] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');

  const vouchersQuery = useQuery({
    queryKey: ['accounting', 'vouchers', voucherType, status, search],
    queryFn: () =>
      accountingApi.listVouchers({
        voucherType: voucherType || undefined,
        status: status || undefined,
        search: search || undefined,
      }),
  });

  return (
    <WorkspaceShell
      title="Accounting Vouchers"
      subtitle="Double-entry journal, payment, receipt, contra, sales & purchase vouchers"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Vouchers' }]}
    >
      <AccountingNav />

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap gap-2">
            <Input
              placeholder="Search voucher # or narration..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-56"
            />
            <Select value={voucherType} onChange={(e) => setVoucherType(e.target.value)} className="w-40">
              <option value="">All Types</option>
              {VOUCHER_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
            <Select value={status} onChange={(e) => setStatus(e.target.value)} className="w-44">
              <option value="">All Statuses</option>
              {VOUCHER_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>
          </div>
          <Link href="/organization/accounting/vouchers/new">
            <Button size="sm">+ New Voucher</Button>
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Voucher #</th>
                <th className="py-2 pr-3">Type</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Period</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">Narration</th>
                <th className="py-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody>
              {(vouchersQuery.data ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">
                    No vouchers match your filters.
                  </td>
                </tr>
              ) : (
                (vouchersQuery.data ?? []).map((v) => (
                  <tr key={v.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-medium">
                      <Link
                        href={`/organization/accounting/vouchers/${v.id}`}
                        className="text-[#0f2942] hover:underline"
                      >
                        {v.voucherNumber}
                      </Link>
                    </td>
                    <td className="py-2 pr-3">{v.voucherType}</td>
                    <td className="py-2 pr-3">{String(v.voucherDate).slice(0, 10)}</td>
                    <td className="py-2 pr-3">{v.period?.periodCode ?? '-'}</td>
                    <td className="py-2 pr-3">{v.status}</td>
                    <td className="py-2 pr-3 max-w-xs truncate">{v.narration ?? '-'}</td>
                    <td className="py-2 text-right font-medium">{formatInr(v.totalDebit)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
