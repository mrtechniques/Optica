'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { accountingApi } from '@/lib/accounting-api';

function fmtInr(v: number) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(v);
}

export default function PettyCashPage() {
  const qc = useQueryClient();
  const [openingBalance, setOpeningBalance] = useState('5000');
  const [repAmount, setRepAmount] = useState('');
  const [repDesc, setRepDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expDesc, setExpDesc] = useState('');
  const [expPayee, setExpPayee] = useState('');
  const [physCount, setPhysCount] = useState('');
  const [physExp, setPhysExp] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['accounting', 'petty-cash-fund'],
    queryFn: () => accountingApi.getPettyCashFund(),
  });

  const refresh = async () => {
    setErrorMsg(null);
    await qc.invalidateQueries({ queryKey: ['accounting', 'petty-cash-fund'] });
  };

  const createFundMut = useMutation({
    mutationFn: () => accountingApi.createPettyCashFund({ openingBalance }),
    onSuccess: refresh,
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  const replenishMut = useMutation({
    mutationFn: () =>
      accountingApi.replenishPettyCash(query.data!.fund!.id, {
        amount: repAmount,
        description: repDesc || 'Petty cash replenishment',
      }),
    onSuccess: async () => {
      setRepAmount('');
      setRepDesc('');
      await refresh();
    },
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  const expenseMut = useMutation({
    mutationFn: () =>
      accountingApi.recordPettyCashExpense(query.data!.fund!.id, {
        amount: expAmount,
        description: expDesc,
        payee: expPayee || undefined,
      }),
    onSuccess: async () => {
      setExpAmount('');
      setExpDesc('');
      setExpPayee('');
      await refresh();
    },
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  const reconcileMut = useMutation({
    mutationFn: () =>
      accountingApi.reconcilePettyCash(query.data!.fund!.id, {
        physicalCount: physCount,
        explanation: physExp || 'Physical cash count reconciliation',
      }),
    onSuccess: async () => {
      setPhysCount('');
      setPhysExp('');
      await refresh();
    },
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  const d = query.data;

  return (
    <WorkspaceShell
      title="Branch Petty Cash"
      subtitle="Branch petty cash fund, replenishment, expenses & physical cash reconciliation"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Petty Cash' },
      ]}
    >
      {errorMsg ? (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      ) : null}

      {!d?.fund ? (
        <div className="rounded-lg border border-slate-200 bg-white p-6">
          <h3 className="text-sm font-semibold mb-2">Initialize Branch Petty Cash Fund</h3>
          <div className="flex items-center gap-3 text-xs">
            <input
              type="number"
              min={0}
              step="0.01"
              value={openingBalance}
              onChange={(e) => setOpeningBalance(e.target.value)}
              className="w-40 rounded border border-slate-300 px-3 py-1.5"
            />
            <button
              type="button"
              onClick={() => createFundMut.mutate()}
              className="rounded bg-[#0f2942] px-4 py-1.5 font-medium text-white"
            >
              Create Fund
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Current Available Balance</div>
              <div className="text-2xl font-semibold mt-1 text-teal-700">
                {fmtInr(d.fund.currentBalance)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Opening Balance</div>
              <div className="text-xl font-semibold mt-1">{fmtInr(d.fund.openingBalance)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Transactions Logged</div>
              <div className="text-xl font-semibold mt-1">{d.transactions.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold">Record Petty Cash Expense</h3>
              <input
                type="number"
                placeholder="Amount"
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <input
                type="text"
                placeholder="Payee"
                value={expPayee}
                onChange={(e) => setExpPayee(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <input
                type="text"
                placeholder="Description"
                value={expDesc}
                onChange={(e) => setExpDesc(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={() => expenseMut.mutate()}
                className="w-full rounded bg-[#0f2942] py-1.5 font-medium text-white"
              >
                Post Expense
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold">Replenish Fund</h3>
              <input
                type="number"
                placeholder="Amount"
                value={repAmount}
                onChange={(e) => setRepAmount(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <input
                type="text"
                placeholder="Description"
                value={repDesc}
                onChange={(e) => setRepDesc(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={() => replenishMut.mutate()}
                className="w-full rounded bg-teal-600 py-1.5 font-medium text-white"
              >
                Replenish from Bank
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold">Physical Cash Reconciliation</h3>
              <input
                type="number"
                placeholder="Physical Cash Counted"
                value={physCount}
                onChange={(e) => setPhysCount(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <input
                type="text"
                placeholder="Explanation"
                value={physExp}
                onChange={(e) => setPhysExp(e.target.value)}
                className="w-full rounded border border-slate-300 px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={() => reconcileMut.mutate()}
                className="w-full rounded border border-slate-300 py-1.5 font-medium hover:bg-slate-50"
              >
                Record Reconciliation
              </button>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
            <h3 className="text-sm font-semibold mb-3">Transaction History</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3 text-right">Amount</th>
                  <th className="py-2 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody>
                {d.transactions.map((t) => (
                  <tr key={t.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3">{String(t.txnDate).slice(0, 10)}</td>
                    <td className="py-2 pr-3">{t.txnType}</td>
                    <td className="py-2 pr-3">{t.description}</td>
                    <td className="py-2 pr-3 text-right">{fmtInr(t.amount)}</td>
                    <td className="py-2 text-right font-medium">{fmtInr(t.balanceAfter)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </WorkspaceShell>
  );
}
