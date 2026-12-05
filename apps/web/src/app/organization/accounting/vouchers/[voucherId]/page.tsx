'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AccountingNav, Button, Input, Select, formatInr } from '@/components/accounting/accounting-nav';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { accountingApi } from '@/lib/accounting-api';
import { ApiClientError } from '@/lib/api-client';

function VoucherDetailContent() {
  const params = useParams<{ voucherId: string }>();
  const voucherId = params.voucherId;
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const voucherQuery = useQuery({
    queryKey: ['accounting', 'voucher', voucherId],
    queryFn: () => accountingApi.getVoucher(voucherId),
    enabled: Boolean(voucherId),
  });

  const actionMutation = useMutation({
    mutationFn: async (
      action: 'submit' | 'approve' | 'post' | 'reverse' | 'cancel',
    ): Promise<unknown> => {
      if (action === 'submit') return accountingApi.submitVoucher(voucherId);
      if (action === 'approve') return accountingApi.approveVoucher(voucherId);
      if (action === 'post') return accountingApi.postVoucher(voucherId);
      if (action === 'reverse') return accountingApi.reverseVoucher(voucherId);
      return accountingApi.cancelVoucher(voucherId);
    },
    onSuccess: async () => {
      setErrorMsg(null);
      setFeedback('Voucher updated successfully.');
      await queryClient.invalidateQueries({ queryKey: ['accounting'] });
    },
    onError: (err) => {
      setFeedback(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Action failed.');
    },
  });

  const v = voucherQuery.data;

  return (
    <WorkspaceShell
      title={v ? `Voucher ${v.voucherNumber}` : 'Voucher Details'}
      subtitle={v ? `${v.voucherType} · ${v.status}` : 'Loading voucher...'}
      breadcrumbs={[
        { label: 'Accounting', href: '/organization/accounting' },
        { label: 'Vouchers', href: '/organization/accounting/vouchers' },
        { label: v?.voucherNumber ?? 'Detail' },
      ]}
    >
      <AccountingNav />

      {feedback ? <FormAlert variant="success" message={feedback} /> : null}
      {errorMsg ? <FormAlert variant="error" message={errorMsg} /> : null}

      {v ? (
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <div className="text-slate-500">Voucher #</div>
                <div className="font-semibold">{v.voucherNumber}</div>
              </div>
              <div>
                <div className="text-slate-500">Date</div>
                <div className="font-semibold">{String(v.voucherDate).slice(0, 10)}</div>
              </div>
              <div>
                <div className="text-slate-500">Period</div>
                <div className="font-semibold">{v.period?.name ?? '-'}</div>
              </div>
              <div>
                <div className="text-slate-500">Status</div>
                <div className="font-semibold">{v.status}</div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {v.status === 'DRAFT' ? (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => actionMutation.mutate('submit')}
                    disabled={actionMutation.isPending}
                  >
                    Submit for Approval
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => actionMutation.mutate('post')}
                    disabled={actionMutation.isPending}
                  >
                    Post
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => actionMutation.mutate('cancel')}
                    disabled={actionMutation.isPending}
                  >
                    Cancel
                  </Button>
                </>
              ) : null}
              {v.status === 'PENDING_APPROVAL' ? (
                <Button
                  size="sm"
                  onClick={() => actionMutation.mutate('approve')}
                  disabled={actionMutation.isPending}
                >
                  Approve
                </Button>
              ) : null}
              {v.status === 'APPROVED' ? (
                <Button
                  size="sm"
                  onClick={() => actionMutation.mutate('post')}
                  disabled={actionMutation.isPending}
                >
                  Post
                </Button>
              ) : null}
              {v.status === 'POSTED' && !v.reversedVoucherId ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => actionMutation.mutate('reverse')}
                  disabled={actionMutation.isPending}
                >
                  Reverse Voucher
                </Button>
              ) : null}
            </div>
          </div>

          {v.reversedVoucher ? (
            <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2.5">
              Reversed by{' '}
              <Link
                href={`/organization/accounting/vouchers/${v.reversedVoucher.id}`}
                className="font-semibold underline"
              >
                {v.reversedVoucher.voucherNumber}
              </Link>
            </div>
          ) : null}

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-3">Ledger Account</th>
                  <th className="py-2 pr-3">Narration</th>
                  <th className="py-2 pr-3 text-right">Debit</th>
                  <th className="py-2 text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {(v.lines ?? []).map((l) => (
                  <tr key={l.id} className="border-b border-slate-100">
                    <td className="py-2 pr-3 font-medium">
                      {l.ledgerAccount?.code} - {l.ledgerAccount?.name}
                    </td>
                    <td className="py-2 pr-3">{l.narration ?? '-'}</td>
                    <td className="py-2 pr-3 text-right">
                      {l.debitAmount > 0 ? formatInr(l.debitAmount) : '-'}
                    </td>
                    <td className="py-2 text-right">
                      {l.creditAmount > 0 ? formatInr(l.creditAmount) : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 font-semibold">
                  <td colSpan={2} className="py-2 pr-3">Total</td>
                  <td className="py-2 pr-3 text-right">{formatInr(v.totalDebit)}</td>
                  <td className="py-2 text-right">{formatInr(v.totalCredit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function VoucherDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-slate-500">Loading voucher...</div>}>
      <VoucherDetailContent />
    </Suspense>
  );
}
