'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

export default function BankingPage() {
  const queryClient = useQueryClient();
  const [selectedBankId, setSelectedBankId] = useState('');
  const [accountName, setAccountName] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');

  const [txnDate, setTxnDate] = useState('2026-04-01');
  const [description, setDescription] = useState('');
  const [depositAmount, setDepositAmount] = useState('');
  const [withdrawalAmount, setWithdrawalAmount] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const banksQuery = useQuery({
    queryKey: ['accounting', 'bank-accounts'],
    queryFn: () => accountingApi.listBankAccounts(),
  });

  const txnsQuery = useQuery({
    queryKey: ['accounting', 'bank-txns', selectedBankId],
    queryFn: () => accountingApi.listBankTransactions(selectedBankId),
    enabled: Boolean(selectedBankId),
  });

  const createBankMutation = useMutation({
    mutationFn: () =>
      accountingApi.createBankAccount({
        accountName,
        bankName,
        accountNumber,
        ifscCode: ifscCode || undefined,
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Bank account added.');
      setAccountName('');
      setBankName('');
      setAccountNumber('');
      setIfscCode('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'bank-accounts'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to create bank account.');
    },
  });

  const addTxnMutation = useMutation({
    mutationFn: () =>
      accountingApi.addBankTransaction(selectedBankId, {
        transactionDate: txnDate,
        description,
        depositAmount: Number(depositAmount || 0),
        withdrawalAmount: Number(withdrawalAmount || 0),
      }),
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Bank statement transaction recorded.');
      setDescription('');
      setDepositAmount('');
      setWithdrawalAmount('');
      await queryClient.invalidateQueries({ queryKey: ['accounting', 'bank-txns', selectedBankId] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to add transaction.');
    },
  });

  return (
    <WorkspaceShell
      title="Banking & Cash Management"
      subtitle="Manage bank accounts, statement lines & reconciliation"
      breadcrumbs={[{ label: 'Accounting', href: '/organization/accounting' }, { label: 'Banking' }]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="mb-4 flex justify-end">
        <Link href="/organization/accounting/banking/reconciliation">
          <Button size="sm" variant="outline">Open Bank Reconciliation</Button>
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <h3 className="text-sm font-semibold mb-3">Bank Accounts</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 pr-3">Bank</th>
                  <th className="py-2 pr-3">A/C #</th>
                  <th className="py-2 pr-3">Ledger</th>
                  <th className="py-2 text-right">Txns</th>
                </tr>
              </thead>
              <tbody>
                {(banksQuery.data ?? []).map((b) => (
                  <tr key={b.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-medium">{b.accountName}</td>
                    <td className="py-2 pr-3">{b.bankName}</td>
                    <td className="py-2 pr-3 font-mono">{b.accountNumber}</td>
                    <td className="py-2 pr-3">{b.ledgerAccount.code} - {b.ledgerAccount.name}</td>
                    <td className="py-2 text-right">{b._count.transactions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold">Statement Transactions</h3>
              <Select
                value={selectedBankId}
                onChange={(e) => setSelectedBankId(e.target.value)}
                className="w-60"
              >
                <option value="">Select bank account...</option>
                {(banksQuery.data ?? []).map((b) => (
                  <option key={b.id} value={b.id}>{b.accountName}</option>
                ))}
              </Select>
            </div>

            {selectedBankId ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                  <Input type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} />
                  <Input
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Description"
                    className="sm:col-span-2"
                  />
                  <Input
                    type="number"
                    placeholder="Deposit"
                    value={depositAmount}
                    onChange={(e) => setDepositAmount(e.target.value)}
                  />
                  <Input
                    type="number"
                    placeholder="Withdrawal"
                    value={withdrawalAmount}
                    onChange={(e) => setWithdrawalAmount(e.target.value)}
                  />
                </div>
                <Button
                  size="sm"
                  onClick={() => addTxnMutation.mutate()}
                  disabled={!description || addTxnMutation.isPending}
                >
                  Add Statement Line
                </Button>

                <table className="w-full text-xs mt-3">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-slate-500">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Description</th>
                      <th className="py-2 pr-3 text-right">Deposit</th>
                      <th className="py-2 pr-3 text-right">Withdrawal</th>
                      <th className="py-2 text-right">Reconciled</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(txnsQuery.data ?? []).map((t) => (
                      <tr key={t.id} className="border-b border-slate-100">
                        <td className="py-2 pr-3">{String(t.transactionDate).slice(0, 10)}</td>
                        <td className="py-2 pr-3">{t.description}</td>
                        <td className="py-2 pr-3 text-right">{t.depositAmount > 0 ? formatInr(t.depositAmount) : '-'}</td>
                        <td className="py-2 pr-3 text-right">{t.withdrawalAmount > 0 ? formatInr(t.withdrawalAmount) : '-'}</td>
                        <td className="py-2 text-right">{t.isReconciled ? 'Yes' : 'Pending'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : null}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-4 h-fit space-y-3">
          <h3 className="text-sm font-semibold">Add Bank Account</h3>
          <Input placeholder="Account Name" value={accountName} onChange={(e) => setAccountName(e.target.value)} />
          <Input placeholder="Bank Name" value={bankName} onChange={(e) => setBankName(e.target.value)} />
          <Input placeholder="Account Number" value={accountNumber} onChange={(e) => setAccountNumber(e.target.value)} />
          <Input placeholder="IFSC Code" value={ifscCode} onChange={(e) => setIfscCode(e.target.value)} />
          <Button
            className="w-full"
            onClick={() => createBankMutation.mutate()}
            disabled={!accountName || !bankName || !accountNumber || createBankMutation.isPending}
          >
            Create Bank Account
          </Button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
