'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Loader2, Send, Truck } from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { procurementApi } from '@/lib/procurement-api';

function PurchaseReturnDetailContent() {
  const params = useParams<{ returnId: string }>();
  const returnId = params.returnId;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: ret, isLoading } = useQuery({
    queryKey: ['procurement', 'return', returnId],
    queryFn: () => procurementApi.getReturn(returnId),
    enabled: Boolean(returnId),
  });

  const permissions = new Set(context?.permissions ?? []);
  const isOwner = Boolean(context?.isOwner);
  const canCreate =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_RETURN);
  const canApprove =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_RETURN);
  const canDispatch =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_DISPATCH_RETURN);

  async function runAction(fn: () => Promise<unknown>, msg: string) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await fn();
      setSuccess(msg);
      await queryClient.invalidateQueries({
        queryKey: ['procurement', 'return', returnId],
      });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Return action failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title={ret ? ret.returnNumber : 'Purchase Return'}
      subtitle={
        ret
          ? `${ret.supplier.supplierName} • ${ret.branch.name} • ${ret.status}`
          : 'Loading return...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'Returns', href: '/organization/procurement/returns' },
        { label: ret?.returnNumber ?? 'Detail' },
      ]}
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading return...
        </div>
      ) : ret ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Status</div>
                <div className="font-semibold text-slate-900">{ret.status}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Return Total</div>
                <div className="font-bold text-teal-800">₹{ret.totalAmount}</div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-slate-500">Reason</div>
                <div>{ret.reason}</div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {ret.status === 'DRAFT' && canCreate ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.submitReturn(ret.id),
                      'Return submitted for approval.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit
                </button>
              ) : null}

              {(ret.status === 'DRAFT' || ret.status === 'PENDING_APPROVAL') &&
              canApprove ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.approveReturn(ret.id),
                      'Return approved.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  Approve Return
                </button>
              ) : null}

              {ret.status === 'APPROVED' && canDispatch ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.dispatchReturn(ret.id),
                      'Return dispatched and stock deducted via inventory ledger.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Truck className="h-3.5 w-3.5" />
                  Dispatch &amp; Deduct Stock
                </button>
              ) : null}

              {ret.status === 'DISPATCHED' && canDispatch ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.confirmReturn(ret.id),
                      'Confirmed by supplier.',
                    )
                  }
                  className="rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white"
                >
                  Confirm by Supplier
                </button>
              ) : null}
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Product / SKU</th>
                  <th className="px-4 py-3">Quantity</th>
                  <th className="px-4 py-3">Unit Cost</th>
                  <th className="px-4 py-3">Condition</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(ret.items ?? []).map((item) => (
                  <tr key={item.id}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {item.product.name}
                      </div>
                      <div className="font-mono text-slate-500">
                        {item.productVariant.sku}
                        {item.inventoryBatch
                          ? ` • Lot ${item.inventoryBatch.batchNumber}`
                          : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium">
                      {item.quantity} {item.unit}
                    </td>
                    <td className="px-4 py-3">₹{item.unitCost}</td>
                    <td className="px-4 py-3">{item.condition}</td>
                    <td className="px-4 py-3 text-slate-600">{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function PurchaseReturnDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading return...
        </div>
      }
    >
      <PurchaseReturnDetailContent />
    </Suspense>
  );
}
