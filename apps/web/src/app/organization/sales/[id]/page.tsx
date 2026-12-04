'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { SalePaymentPayload, salesApi } from '@/lib/sales-api';

function SaleDetailInner() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const queryClient = useQueryClient();

  const [paymentMethod, setPaymentMethod] =
    useState<SalePaymentPayload['paymentMethod']>('CASH');
  const [paymentAmount, setPaymentAmount] = useState('');
  const [voidReason, setVoidReason] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: sale, isLoading, error } = useQuery({
    queryKey: ['sales', 'detail', id],
    queryFn: () => salesApi.getSale(id),
    enabled: Boolean(id),
  });

  const payMutation = useMutation({
    mutationFn: () =>
      salesApi.addPaymentToSale(id, {
        paymentMethod,
        amount: Number(paymentAmount).toFixed(2),
      }),
    onSuccess: () => {
      setPaymentAmount('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['sales', 'detail', id] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Payment failed'),
  });

  const voidMutation = useMutation({
    mutationFn: () => salesApi.voidSale(id, voidReason),
    onSuccess: () => {
      setVoidReason('');
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['sales', 'detail', id] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Void failed'),
  });

  return (
    <WorkspaceShell
      title={sale ? `Sale ${sale.saleNumber}` : 'Sale Details'}
      subtitle="Line items, customer roles, payment allocations, and invoice links."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'History', href: '/organization/sales/history' },
        { label: sale?.saleNumber ?? 'Detail' },
      ]}
      actions={
        sale && sale.status === 'COMPLETED' ? (
          <Link
            href={`/organization/sales/returns/new?saleId=${sale.id}`}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Create Return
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
              (error instanceof Error ? error.message : 'Unable to load sale')
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          sale && (
            <>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Customer / Walk-in</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {sale.customer?.displayName ?? sale.walkInName ?? 'Walk-in'}
                  </p>
                  {sale.payerCustomer && (
                    <p className="text-xs text-slate-500">
                      Payer: {sale.payerCustomer.displayName}
                    </p>
                  )}
                  {sale.wearerCustomer && (
                    <p className="text-xs text-slate-500">
                      Wearer: {sale.wearerCustomer.displayName}
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Totals</p>
                  <p className="mt-1 text-lg font-bold text-slate-900">
                    ₹{Number(sale.grandTotal).toFixed(2)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Paid: ₹{Number(sale.paidAmount).toFixed(2)} • Due: ₹
                    {Number(sale.balanceDue).toFixed(2)}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="text-xs text-slate-500">Status & Invoice</p>
                  <p className="mt-1 font-semibold text-slate-900">
                    {sale.status} ({sale.paymentStatus})
                  </p>
                  {sale.invoices?.[0] && (
                    <Link
                      href={`/organization/sales/invoices/${sale.invoices[0].id}`}
                      className="text-xs font-medium text-teal-700 hover:underline"
                    >
                      Open {sale.invoices[0].invoiceNumber}
                    </Link>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-5">
                <h2 className="text-sm font-semibold text-slate-900 mb-3">
                  Items
                </h2>
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="py-2">Product</th>
                      <th className="py-2 text-right">Qty</th>
                      <th className="py-2 text-right">Rate</th>
                      <th className="py-2 text-right">Tax</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sale.items.map((item) => (
                      <tr key={String(item.id)}>
                        <td className="py-2.5">
                          {String(item.productNameSnapshot)}
                        </td>
                        <td className="py-2.5 text-right">
                          {String(item.quantity)}
                        </td>
                        <td className="py-2.5 text-right">
                          ₹{Number(item.unitPrice).toFixed(2)}
                        </td>
                        <td className="py-2.5 text-right">
                          ₹{Number(item.taxAmount).toFixed(2)}
                        </td>
                        <td className="py-2.5 text-right font-medium">
                          ₹{Number(item.lineTotal).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {Number(sale.balanceDue) > 0 && sale.status === 'COMPLETED' && (
                <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Collect Balance Payment
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    <select
                      value={paymentMethod}
                      onChange={(e) =>
                        setPaymentMethod(
                          e.target.value as SalePaymentPayload['paymentMethod'],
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
                      placeholder={Number(sale.balanceDue).toFixed(2)}
                      value={paymentAmount}
                      onChange={(e) => setPaymentAmount(e.target.value)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      disabled={payMutation.isPending || !paymentAmount}
                      onClick={() => payMutation.mutate()}
                      className="rounded-lg bg-teal-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                      Record Payment
                    </button>
                  </div>
                </div>
              )}

              {sale.status === 'COMPLETED' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-rose-900">
                    Void Sale
                  </h3>
                  <div className="flex flex-wrap gap-3">
                    <input
                      type="text"
                      placeholder="Reason for voiding sale..."
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      className="flex-1 min-w-[220px] rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      disabled={voidMutation.isPending || !voidReason.trim()}
                      onClick={() => voidMutation.mutate()}
                      className="rounded-lg bg-rose-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      Void & Restock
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

export default function SaleDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <SaleDetailInner />
    </Suspense>
  );
}
