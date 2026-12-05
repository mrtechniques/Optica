'use client';

import { VOUCHER_TYPES } from '@optica/validators';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

interface DraftLine {
  ledgerAccountId: string;
  debitAmount: string;
  creditAmount: string;
  narration: string;
}

export default function NewVoucherPage() {
  const router = useRouter();
  const [voucherType, setVoucherType] = useState<string>('JOURNAL');
  const [voucherDate, setVoucherDate] = useState<string>('2026-04-01');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([
    { ledgerAccountId: '', debitAmount: '', creditAmount: '', narration: '' },
    { ledgerAccountId: '', debitAmount: '', creditAmount: '', narration: '' },
  ]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['accounting', 'accounts', 'active'],
    queryFn: () => accountingApi.listAccounts({ activeOnly: 'true' }),
  });

  const createMutation = useMutation({
    mutationFn: (postImmediately: boolean) =>
      accountingApi.createVoucher({
        voucherType,
        voucherDate,
        referenceNumber: referenceNumber || undefined,
        narration: narration || undefined,
        postImmediately,
        lines: lines.map((l) => ({
          ledgerAccountId: l.ledgerAccountId,
          debitAmount: Number(l.debitAmount || 0),
          creditAmount: Number(l.creditAmount || 0),
          narration: l.narration || undefined,
        })),
      }),
    onSuccess: (created) => {
      router.push(`/organization/accounting/vouchers/${created.id}`);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to save voucher.');
    },
  });

  const totalDebit = lines.reduce((sum, l) => sum + Number(l.debitAmount || 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + Number(l.creditAmount || 0), 0);
  const isBalanced = totalDebit > 0 && Math.abs(totalDebit - totalCredit) < 0.005;

  const updateLine = (index: number, patch: Partial<DraftLine>) => {
    setLines((prev) => prev.map((l, idx) => (idx === index ? { ...l, ...patch } : l)));
  };

  return (
    <WorkspaceShell
      title="New Accounting Voucher"
      subtitle="Create a balanced double-entry voucher"
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Vouchers', href: '/organization/accounting/vouchers' },
        { label: 'New' },
      ]}
    >
      <AccountingNav />

      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Voucher Type</label>
            <Select value={voucherType} onChange={(e) => setVoucherType(e.target.value)}>
              {VOUCHER_TYPES.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Voucher Date</label>
            <Input
              type="date"
              value={voucherDate}
              onChange={(e) => setVoucherDate(e.target.value)}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Reference #</label>
            <Input
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="Optional ref"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Narration</label>
            <Input
              value={narration}
              onChange={(e) => setNarration(e.target.value)}
              placeholder="Voucher description"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Ledger Account</th>
                <th className="py-2 pr-3 w-36">Debit (INR)</th>
                <th className="py-2 pr-3 w-36">Credit (INR)</th>
                <th className="py-2 pr-3">Line Narration</th>
                <th className="py-2 w-16"></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => (
                <tr key={idx} className="border-b border-slate-100">
                  <td className="py-2 pr-3">
                    <Select
                      value={line.ledgerAccountId}
                      onChange={(e) => updateLine(idx, { ledgerAccountId: e.target.value })}
                    >
                      <option value="">Select ledger...</option>
                      {(accountsQuery.data ?? []).map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.code} - {acc.name}
                        </option>
                      ))}
                    </Select>
                  </td>
                  <td className="py-2 pr-3">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.debitAmount}
                      onChange={(e) =>
                        updateLine(idx, {
                          debitAmount: e.target.value,
                          creditAmount: e.target.value ? '' : line.creditAmount,
                        })
                      }
                      placeholder="0.00"
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={line.creditAmount}
                      onChange={(e) =>
                        updateLine(idx, {
                          creditAmount: e.target.value,
                          debitAmount: e.target.value ? '' : line.debitAmount,
                        })
                      }
                      placeholder="0.00"
                    />
                  </td>
                  <td className="py-2 pr-3">
                    <Input
                      value={line.narration}
                      onChange={(e) => updateLine(idx, { narration: e.target.value })}
                      placeholder="Optional note"
                    />
                  </td>
                  <td className="py-2 text-right">
                    {lines.length > 2 ? (
                      <button
                        type="button"
                        onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                        className="text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-4">
          <div className="flex items-center gap-4 text-xs">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  { ledgerAccountId: '', debitAmount: '', creditAmount: '', narration: '' },
                ])
              }
            >
              + Add Line
            </Button>
            <span>
              Total Debit: <strong>{formatInr(totalDebit)}</strong>
            </span>
            <span>
              Total Credit: <strong>{formatInr(totalCredit)}</strong>
            </span>
            <span className={isBalanced ? 'text-emerald-700 font-semibold' : 'text-rose-600 font-semibold'}>
              {isBalanced ? 'Balanced' : 'Unbalanced'}
            </span>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={!isBalanced || createMutation.isPending}
              onClick={() => createMutation.mutate(false)}
            >
              Save as Draft
            </Button>
            <Button
              type="button"
              disabled={!isBalanced || createMutation.isPending}
              onClick={() => createMutation.mutate(true)}
            >
              Post Voucher
            </Button>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
