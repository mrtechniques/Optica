'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function BankReconciliationPage() {
  const queryClient = useQueryClient();
  const [bankAccountId, setBankAccountId] = useState('');
  const [statementDate, setStatementDate] = useState('2026-04-30');
  const [statementBalance, setStatementBalance] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const banksQuery = useQuery({
    queryKey: ['accounting', 'bank-accounts'],
    queryFn: () => accountingApi.listBankAccounts(),
  });

  const txnsQuery = useQuery({
    queryKey: ['accounting', 'bank-txns', bankAccountId],
    queryFn: () => accountingApi.listBankTransactions(bankAccountId),
    enabled: Boolean(bankAccountId),
  });

  const recsQuery = useQuery({
    queryKey: ['accounting', 'bank-recs', bankAccountId],
    queryFn: () => accountingApi.listReconciliations(bankAccountId || undefined),
  });

  const reconcileMutation = useMutation({
    mutationFn: () =>
      accountingApi.reconcileBank({
        bankAccountId,
        statementDate,
        statementBalance: Number(statementBalance || 0),
        lines: selectedIds.map((id) => ({ bankTransactionId: id })),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Bank reconciliation completed.');
      setSelectedIds([]);
      await queryClient.invalidateQueries({ queryKey: ['accounting'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Reconciliation failed.');
    },
  });

  const pendingTxns = (txnsQuery.data ?? []).filter((t) => !t.isReconciled);

  const toggle = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  return (
    <WorkspaceShell
      title="Bank Reconciliation"
      subtitle="Match bank statement transactions and record statement balances"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Banking', href: '/organization/accounting/banking' },
        { label: 'Reconciliation' },
      ]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-4 mb-6">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <Select value={bankAccountId} onChange={(e) => setBankAccountId(e.target.value)}>
            <option value="">Select bank account...</option>
            {(banksQuery.data ?? []).map((b) => (
              <option key={b.id} value={b.id}>{b.accountName}</option>
            ))}
          </Select>
          <Input type="date" value={statementDate} onChange={(e) => setStatementDate(e.target.value)} />
          <Input
            type="number"
            placeholder="Statement Closing Balance"
            value={statementBalance}
            onChange={(e) => setStatementBalance(e.target.value)}
          />
          <Button
            disabled={!bankAccountId || selectedIds.length === 0 || reconcileMutation.isPending}
            onClick={() => reconcileMutation.mutate()}
          >
            Reconcile Selected ({selectedIds.length})
          </Button>
        </div>

        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3 w-10">Pick</th>
              <th className="py-2 pr-3">Date</th>
              <th className="py-2 pr-3">Description</th>
              <th className="py-2 pr-3 text-right">Deposit</th>
              <th className="py-2 text-right">Withdrawal</th>
            </tr>
          </thead>
          <tbody>
            {pendingTxns.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-6 text-center text-slate-400">
                  No unreconciled bank transactions.
                </td>
              </tr>
            ) : (
              pendingTxns.map((t) => (
                <tr key={t.id} className="border-b border-slate-100">
                  <td className="py-2 pr-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(t.id)}
                      onChange={() => toggle(t.id)}
                    />
                  </td>
                  <td className="py-2 pr-3">{String(t.transactionDate).slice(0, 10)}</td>
                  <td className="py-2 pr-3">{t.description}</td>
                  <td className="py-2 pr-3 text-right">{t.depositAmount > 0 ? formatInr(t.depositAmount) : '-'}</td>
                  <td className="py-2 text-right">{t.withdrawalAmount > 0 ? formatInr(t.withdrawalAmount) : '-'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="text-sm font-semibold mb-3">Reconciliation History</h3>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="py-2 pr-3">Statement Date</th>
              <th className="py-2 pr-3">Bank Account</th>
              <th className="py-2 pr-3 text-right">Statement Balance</th>
              <th className="py-2 pr-3 text-right">Book Balance</th>
              <th className="py-2 text-right">Matched Lines</th>
            </tr>
          </thead>
          <tbody>
            {(recsQuery.data ?? []).map((r) => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="py-2 pr-3">{String(r.statementDate).slice(0, 10)}</td>
                <td className="py-2 pr-3">{r.bankAccount.accountName}</td>
                <td className="py-2 pr-3 text-right">{formatInr(r.statementBalance)}</td>
                <td className="py-2 pr-3 text-right">{formatInr(r.bookBalance)}</td>
                <td className="py-2 text-right">{r._count.lines}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </WorkspaceShell>
  );
}
