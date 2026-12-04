'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { SalePaymentPayload, salesApi } from '@/lib/sales-api';

function SalesReturnDetailInner() {
  const { id } = useParams<{ id: string }>();
  const queryClient = useQueryClient();
  const [refundMethod, setRefundMethod] =
    useState<SalePaymentPayload['paymentMethod']>('CASH');
  const [refundAmount, setRefundAmount] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: ret, isLoading, error } = useQuery({
    queryKey: ['sales', 'return', id],
    queryFn: () => salesApi.getReturn(id),
    enabled: Boolean(id),
  });

  const approveMutation = useMutation({
    mutationFn: () => salesApi.approveReturn(id),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['sales', 'return', id] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Approval failed'),
  });

  const refundMutation = useMutation({
    mutationFn: () =>
      salesApi.issueRefund(id, {
        paymentMethod: refundMethod,
        amount: Number(refundAmount).toFixed(2),
      }),
    onSuccess: () => {
      setRefundAmount('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['sales', 'return', id] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Refund failed'),
  });

  return (
    <WorkspaceShell
      title={ret ? `Return ${ret.returnNumber}` : 'Sales Return'}
      subtitle="Approve return to restock items & issue credit note, then record refund."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Returns', href: '/organization/sales/returns' },
        { label: ret?.returnNumber ?? 'Detail' },
      ]}
      actions={
        ret && ret.status === 'DRAFT' ? (
          <button
            type="button"
            disabled={approveMutation.isPending}
            onClick={() => approveMutation.mutate()}
            className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            Approve Return & Issue Credit Note
          </button>
        ) : ret?.creditNote ? (
          <Link
            href={`/organization/sales/invoices/${ret.creditNote.id}`}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white"
          >
            View {ret.creditNote.invoiceNumber}
          </Link>
        ) : undefined
      }
    >
      <div className="space-y-6">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error ? error.message : 'Unable to load return')
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          ret && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Status</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {ret.status}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Return Total</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    ₹{Number(ret.totalReturnAmount).toFixed(2)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Refunded</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    ₹{Number(ret.refundedAmount).toFixed(2)}
                  </p>
                </div>
              </div>

              {['APPROVED', 'COMPLETED'].includes(ret.status) &&
                Number(ret.refundedAmount) < Number(ret.totalReturnAmount) && (
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Issue Refund
                    </h3>
                    <div className="flex flex-wrap gap-3">
                      <select
                        value={refundMethod}
                        onChange={(e) =>
                          setRefundMethod(
                            e.target
                              .value as SalePaymentPayload['paymentMethod'],
                          )
                        }
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      >
                        <option value="CASH">Cash</option>
                        <option value="UPI">UPI</option>
                        <option value="CARD">Card</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                      </select>
                      <input
                        type="number"
                        step="0.01"
                        placeholder={(
                          Number(ret.totalReturnAmount) -
                          Number(ret.refundedAmount)
                        ).toFixed(2)}
                        value={refundAmount}
                        onChange={(e) => setRefundAmount(e.target.value)}
                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                      />
                      <button
                        type="button"
                        disabled={refundMutation.isPending || !refundAmount}
                        onClick={() => refundMutation.mutate()}
                        className="rounded-lg bg-teal-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                      >
                        Issue Refund
                      </button>
                    </div>
                  </div>
                )}
            </>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function SalesReturnDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <SalesReturnDetailInner />
    </Suspense>
  );
}
