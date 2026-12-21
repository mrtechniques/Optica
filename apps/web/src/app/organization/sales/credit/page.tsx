'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { salesApi } from '@/lib/sales-api';

function fmtInr(v: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(v);
}

export default function CustomerCreditDashboardPage() {
  const qc = useQueryClient();
  const [selectedCustomer, setSelectedCustomer] = useState<{
    id: string;
    name: string;
    outstanding: number;
  } | null>(null);
  const [collectAmount, setCollectAmount] = useState('');
  const [collectMethod, setCollectMethod] = useState<'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER'>('CASH');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['sales', 'credit-dashboard'],
    queryFn: () => salesApi.getCreditDashboard(),
  });

  const collectMut = useMutation({
    mutationFn: () =>
      salesApi.collectCustomerCredit({
        customerId: selectedCustomer!.id,
        paymentMethod: collectMethod,
        amount: collectAmount,
      }),
    onSuccess: async () => {
      setSelectedCustomer(null);
      setCollectAmount('');
      setErrorMsg(null);
      await qc.invalidateQueries({ queryKey: ['sales', 'credit-dashboard'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Collection failed');
    },
  });

  const d = query.data;

  return (
    <WorkspaceShell
      title="Customer Credit & Receivables"
      subtitle="Outstanding credit balances, ageing buckets & multi-invoice collections"
      breadcrumbs={[
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Customer Credit' },
      ]}
    >
      {errorMsg ? (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Total Outstanding Credit</div>
          <div className="text-lg font-semibold mt-1">
            {fmtInr(d?.summary.totalOutstandingCredit ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Current (Not Yet Due)</div>
          <div className="text-lg font-semibold mt-1 text-teal-700">
            {fmtInr(d?.summary.currentReceivables ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Overdue Receivables</div>
          <div className="text-lg font-semibold mt-1 text-rose-700">
            {fmtInr(d?.summary.overdueReceivables ?? 0)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="text-xs text-slate-500">Open / Settled Invoices</div>
          <div className="text-lg font-semibold mt-1">
            {d?.summary.openCreditInvoicesCount ?? 0} / {d?.summary.fullySettledCount ?? 0}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 mb-6">
        <h3 className="text-sm font-semibold mb-3">Receivables Ageing</h3>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div className="rounded bg-slate-50 p-3">
            <div className="text-slate-500">Not Yet Due</div>
            <div className="font-semibold mt-1">{fmtInr(d?.ageingBuckets.notYetDue ?? 0)}</div>
          </div>
          <div className="rounded bg-slate-50 p-3">
            <div className="text-slate-500">1–30 Days</div>
            <div className="font-semibold mt-1">{fmtInr(d?.ageingBuckets.days1To30 ?? 0)}</div>
          </div>
          <div className="rounded bg-slate-50 p-3">
            <div className="text-slate-500">31–60 Days</div>
            <div className="font-semibold mt-1">{fmtInr(d?.ageingBuckets.days31To60 ?? 0)}</div>
          </div>
          <div className="rounded bg-slate-50 p-3">
            <div className="text-slate-500">61–90 Days</div>
            <div className="font-semibold mt-1">{fmtInr(d?.ageingBuckets.days61To90 ?? 0)}</div>
          </div>
          <div className="rounded bg-rose-50 p-3">
            <div className="text-rose-700">&gt; 90 Days</div>
            <div className="font-semibold mt-1 text-rose-800">{fmtInr(d?.ageingBuckets.daysOver90 ?? 0)}</div>
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <h3 className="text-sm font-semibold mb-3">Customer-wise Credit Balances</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Customer</th>
              <th className="py-2 pr-3 text-right">Credit Limit</th>
              <th className="py-2 pr-3 text-right">Open Invoices</th>
              <th className="py-2 pr-3 text-right">Overdue</th>
              <th className="py-2 pr-3 text-right">Outstanding</th>
              <th className="py-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody>
            {(d?.customerWiseBalances ?? []).map((c) => (
              <tr key={c.customerId} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-medium">
                  {c.customerName}
                  {c.creditBlocked ? (
                    <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] text-rose-700">
                      Blocked
                    </span>
                  ) : null}
                </td>
                <td className="py-2 pr-3 text-right">{fmtInr(c.creditLimit)}</td>
                <td className="py-2 pr-3 text-right">{c.openInvoicesCount}</td>
                <td className="py-2 pr-3 text-right text-rose-700">{fmtInr(c.overdueBalance)}</td>
                <td className="py-2 pr-3 text-right font-semibold">{fmtInr(c.outstandingBalance)}</td>
                <td className="py-2 text-right">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomer({
                        id: c.customerId,
                        name: c.customerName,
                        outstanding: c.outstandingBalance,
                      });
                      setCollectAmount(c.outstandingBalance.toFixed(2));
                    }}
                    className="rounded border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50"
                  >
                    Collect
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {selectedCustomer ? (
        <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold mb-3">
            Collect Payment — {selectedCustomer.name} (Due: {fmtInr(selectedCustomer.outstanding)})
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <select
              value={collectMethod}
              onChange={(e) => setCollectMethod(e.target.value as typeof collectMethod)}
              className="rounded border border-slate-300 px-2.5 py-1.5"
            >
              <option value="CASH">Cash</option>
              <option value="UPI">UPI</option>
              <option value="CARD">Card</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
            </select>
            <input
              type="number"
              min={0}
              step="0.01"
              value={collectAmount}
              onChange={(e) => setCollectAmount(e.target.value)}
              className="w-40 rounded border border-slate-300 px-2.5 py-1.5"
            />
            <button
              type="button"
              disabled={collectMut.isPending}
              onClick={() => collectMut.mutate()}
              className="rounded bg-[#0f2942] px-4 py-1.5 font-medium text-white hover:bg-[#163a5c]"
            >
              Record Collection
            </button>
            <button
              type="button"
              onClick={() => setSelectedCustomer(null)}
              className="rounded border border-slate-300 px-3 py-1.5"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}
