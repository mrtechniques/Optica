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

export default function ShopExpensesPage() {
  const qc = useQueryClient();
  const [categoryId, setCategoryId] = useState('');
  const [amount, setAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState('');
  const [payee, setPayee] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BANK_TRANSFER' | 'UPI' | 'CARD' | 'PETTY_CASH'>('BANK_TRANSFER');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const catsQuery = useQuery({
    queryKey: ['accounting', 'expense-categories'],
    queryFn: () => accountingApi.listExpenseCategories(),
  });
  const listQuery = useQuery({
    queryKey: ['accounting', 'shop-expenses'],
    queryFn: () => accountingApi.listExpenses(),
  });

  const refresh = async () => {
    setErrorMsg(null);
    await qc.invalidateQueries({ queryKey: ['accounting', 'shop-expenses'] });
  };

  const createMut = useMutation({
    mutationFn: () =>
      accountingApi.createExpense({
        categoryId: categoryId || catsQuery.data?.[0]?.id || '',
        amount,
        expenseDate: expenseDate || new Date().toISOString().slice(0, 10),
        payee,
        paymentMethod,
        description,
      }),
    onSuccess: async () => {
      setAmount('');
      setPayee('');
      setDescription('');
      await refresh();
    },
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  const decideMut = useMutation({
    mutationFn: ({ id, approved }: { id: string; approved: boolean }) =>
      accountingApi.decideExpense(id, {
        approved,
        ...(approved ? {} : { rejectionReason: 'Rejected by reviewer' }),
      }),
    onSuccess: refresh,
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  const payMut = useMutation({
    mutationFn: (id: string) => accountingApi.payExpense(id),
    onSuccess: refresh,
    onError: (e) => setErrorMsg(e instanceof Error ? e.message : 'Failed'),
  });

  return (
    <WorkspaceShell
      title="Shop Expenses"
      subtitle="Branch expense requests, approval workflow & Module 10 double-entry posting"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Shop Expenses' },
      ]}
    >
      {errorMsg ? (
        <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {errorMsg}
        </div>
      ) : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4 mb-6">
        <h3 className="text-sm font-semibold mb-3">New Shop Expense Request</h3>
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
          <select
            value={categoryId || catsQuery.data?.[0]?.id || ''}
            onChange={(e) => setCategoryId(e.target.value)}
            className="rounded border border-slate-300 px-2 py-1.5"
          >
            {(catsQuery.data ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="number"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="rounded border border-slate-300 px-2.5 py-1.5"
          />
          <input
            type="date"
            value={expenseDate}
            onChange={(e) => setExpenseDate(e.target.value)}
            className="rounded border border-slate-300 px-2.5 py-1.5"
          />
          <input
            type="text"
            placeholder="Payee / Vendor"
            value={payee}
            onChange={(e) => setPayee(e.target.value)}
            className="rounded border border-slate-300 px-2.5 py-1.5"
          />
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as typeof paymentMethod)}
            className="rounded border border-slate-300 px-2 py-1.5"
          >
            <option value="BANK_TRANSFER">Bank Transfer</option>
            <option value="CASH">Cash</option>
            <option value="UPI">UPI</option>
            <option value="CARD">Card</option>
            <option value="PETTY_CASH">Petty Cash</option>
          </select>
          <button
            type="button"
            onClick={() => createMut.mutate()}
            className="rounded bg-[#0f2942] px-3 py-1.5 font-medium text-white"
          >
            Submit Expense
          </button>
        </div>
        <input
          type="text"
          placeholder="Expense description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="mt-2 w-full rounded border border-slate-300 px-2.5 py-1.5 text-xs"
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Expense #</th>
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Category</th>
              <th className="py-2 pr-3">Payee</th>
              <th className="py-2 pr-3">Method</th>
              <th className="py-2 pr-3 text-right">Amount</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(listQuery.data?.items ?? []).map((e) => (
              <tr key={e.id} className="border-b border-slate-100">
                <td className="py-2 pr-3 font-mono">{e.expenseNumber}</td>
                <td className="py-2 pr-3">{String(e.expenseDate).slice(0, 10)}</td>
                <td className="py-2 pr-3">{e.category.name}</td>
                <td className="py-2 pr-3">{e.payee}</td>
                <td className="py-2 pr-3">{e.paymentMethod}</td>
                <td className="py-2 pr-3 text-right font-semibold">{fmtInr(e.amount)}</td>
                <td className="py-2 pr-3">{e.approvalStatus}</td>
                <td className="py-2 text-right space-x-1">
                  {e.approvalStatus === 'PENDING' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => decideMut.mutate({ id: e.id, approved: true })}
                        className="rounded border border-teal-600 px-2 py-0.5 text-teal-700"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => decideMut.mutate({ id: e.id, approved: false })}
                        className="rounded border border-rose-500 px-2 py-0.5 text-rose-600"
                      >
                        Reject
                      </button>
                    </>
                  ) : null}
                  {e.approvalStatus === 'APPROVED' ? (
                    <button
                      type="button"
                      onClick={() => payMut.mutate(e.id)}
                      className="rounded bg-[#0f2942] px-2.5 py-0.5 text-white"
                    >
                      Pay &amp; Post
                    </button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
