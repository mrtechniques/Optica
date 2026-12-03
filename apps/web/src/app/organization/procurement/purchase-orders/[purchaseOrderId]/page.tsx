'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Edit3,
  Loader2,
  PackageCheck,
  RotateCcw,
  Send,
  XCircle,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { procurementApi } from '@/lib/procurement-api';

function PurchaseOrderDetailContent() {
  const params = useParams<{ purchaseOrderId: string }>();
  const purchaseOrderId = params.purchaseOrderId;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [reasonMode, setReasonMode] = useState<'reject' | 'cancel' | null>(null);

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: po, isLoading } = useQuery({
    queryKey: ['procurement', 'po', purchaseOrderId],
    queryFn: () => procurementApi.getPurchaseOrder(purchaseOrderId),
    enabled: Boolean(purchaseOrderId),
  });

  const permissions = new Set(context?.permissions ?? []);
  const isOwner = Boolean(context?.isOwner);
  const canUpdate =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_UPDATE_PO);
  const canSubmit =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_SUBMIT_PO);
  const canApprove =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_APPROVE_PO);
  const canReject =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_REJECT_PO);
  const canCancel =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_CANCEL_PO);
  const canCreateGrn =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_CREATE_GRN);

  async function runAction(fn: () => Promise<unknown>, msg: string) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await fn();
      setSuccess(msg);
      setReasonMode(null);
      setActionReason('');
      await queryClient.invalidateQueries({
        queryKey: ['procurement', 'po', purchaseOrderId],
      });
      await queryClient.invalidateQueries({ queryKey: ['procurement'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'PO action failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title={po ? po.purchaseOrderNumber : 'Purchase Order'}
      subtitle={
        po
          ? `${po.supplier.supplierName} • ${po.branch.name} • ${po.status} (Rev ${po.revisionNumber})`
          : 'Loading purchase order...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        {
          label: 'Purchase Orders',
          href: '/organization/procurement/purchase-orders',
        },
        { label: po?.purchaseOrderNumber ?? 'Detail' },
      ]}
      actions={
        po ? (
          <div className="flex flex-wrap gap-2">
            {po.status === 'DRAFT' && canUpdate ? (
              <Link
                href={`/organization/procurement/purchase-orders/${po.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Draft
              </Link>
            ) : null}
            {(po.status === 'APPROVED' || po.status === 'PARTIALLY_RECEIVED') &&
            canCreateGrn ? (
              <Link
                href={`/organization/procurement/grn/new?purchaseOrderId=${po.id}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
              >
                <PackageCheck className="h-3.5 w-3.5" />
                Receive Goods (GRN)
              </Link>
            ) : null}
          </div>
        ) : null
      }
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading purchase order...
        </div>
      ) : po ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="grid gap-4 text-sm sm:grid-cols-4">
              <div>
                <div className="text-xs text-slate-500">Status</div>
                <div className="mt-1 font-semibold text-slate-900">
                  {po.status}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Order / Expected Date</div>
                <div className="mt-1 text-slate-800">
                  {new Date(po.orderDate).toLocaleDateString()}
                  {po.expectedDeliveryDate
                    ? ` → ${new Date(po.expectedDeliveryDate).toLocaleDateString()}`
                    : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Taxable + Tax</div>
                <div className="mt-1 text-slate-800">
                  ₹{po.taxableAmount} + ₹{po.taxAmount}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Grand Total</div>
                <div className="mt-1 text-lg font-bold text-teal-800">
                  ₹{po.grandTotal}
                </div>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {po.status === 'DRAFT' && canSubmit ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.submitPurchaseOrder(po.id),
                      'Purchase order submitted for approval.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit for Approval
                </button>
              ) : null}

              {po.status === 'PENDING_APPROVAL' && canApprove ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.approvePurchaseOrder(po.id),
                      'Purchase order approved.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white"
                >
                  <Check className="h-3.5 w-3.5" />
                  Approve PO
                </button>
              ) : null}

              {po.status === 'PENDING_APPROVAL' && canReject ? (
                <button
                  type="button"
                  onClick={() => setReasonMode('reject')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject PO
                </button>
              ) : null}

              {po.status === 'REJECTED' && canUpdate ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.reopenPurchaseOrder(po.id),
                      'Reopened as revision DRAFT.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reopen as Revision
                </button>
              ) : null}

              {(po.status === 'DRAFT' ||
                po.status === 'PENDING_APPROVAL' ||
                po.status === 'APPROVED') &&
              canCancel ? (
                <button
                  type="button"
                  onClick={() => setReasonMode('cancel')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700"
                >
                  Cancel PO
                </button>
              ) : null}

              {po.status === 'FULLY_RECEIVED' && canApprove ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => procurementApi.closePurchaseOrder(po.id),
                      'Purchase order closed.',
                    )
                  }
                  className="rounded-xl bg-slate-800 px-3.5 py-2 text-xs font-medium text-white"
                >
                  Close PO
                </button>
              ) : null}
            </div>

            {reasonMode ? (
              <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
                <div className="min-w-[240px] flex-1">
                  <TextInput
                    label={
                      reasonMode === 'reject'
                        ? 'Rejection Reason *'
                        : 'Cancellation Reason *'
                    }
                    value={actionReason}
                    onChange={(e) => setActionReason(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || actionReason.trim().length < 3}
                  onClick={() =>
                    runAction(
                      () =>
                        reasonMode === 'reject'
                          ? procurementApi.rejectPurchaseOrder(
                              po.id,
                              actionReason.trim(),
                            )
                          : procurementApi.cancelPurchaseOrder(
                              po.id,
                              actionReason.trim(),
                            ),
                      reasonMode === 'reject'
                        ? 'Purchase order rejected.'
                        : 'Purchase order cancelled.',
                    )
                  }
                  className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
                >
                  Confirm {reasonMode === 'reject' ? 'Rejection' : 'Cancel'}
                </button>
              </div>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-900">
              Line Items
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Product / SKU</th>
                    <th className="px-4 py-2.5">Ordered</th>
                    <th className="px-4 py-2.5">Received</th>
                    <th className="px-4 py-2.5">Outstanding</th>
                    <th className="px-4 py-2.5">Unit Price</th>
                    <th className="px-4 py-2.5">Tax</th>
                    <th className="px-4 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(po.items ?? []).map((item) => {
                    const outstanding = Math.max(
                      0,
                      Number(item.orderedQuantity) -
                        Number(item.receivedQuantity) -
                        Number(item.cancelledQuantity),
                    );
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {item.description ?? item.product?.name}
                          </div>
                          <div className="font-mono text-slate-500">
                            {item.productVariant?.sku} • {item.unit} (x
                            {item.unitConversionFactor})
                          </div>
                        </td>
                        <td className="px-4 py-3 font-medium">
                          {item.orderedQuantity}
                        </td>
                        <td className="px-4 py-3 font-medium text-emerald-700">
                          {item.receivedQuantity}
                        </td>
                        <td className="px-4 py-3 font-medium text-amber-700">
                          {outstanding}
                        </td>
                        <td className="px-4 py-3">₹{item.unitPrice}</td>
                        <td className="px-4 py-3">
                          {item.taxRate}% (₹{item.taxAmount})
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          ₹{item.lineTotal}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Approval History ({po.approvalHistory?.length ?? 0})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs">
                {(po.approvalHistory ?? []).map((h) => (
                  <div key={h.id} className="py-2">
                    <div className="flex justify-between font-medium text-slate-900">
                      <span>
                        {h.action} ({h.previousStatus} → {h.newStatus})
                      </span>
                      <span className="text-slate-500">
                        {new Date(h.createdAt).toLocaleString()}
                      </span>
                    </div>
                    {h.remarks ? (
                      <div className="text-slate-600">{h.remarks}</div>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Linked GRNs ({po.goodsReceivedNotes?.length ?? 0})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-xs">
                {(po.goodsReceivedNotes ?? []).map((g) => (
                  <div key={g.id} className="flex justify-between py-2">
                    <Link
                      href={`/organization/procurement/grn/${g.id}`}
                      className="font-mono font-semibold text-teal-800 hover:underline"
                    >
                      {g.grnNumber}
                    </Link>
                    <span>{g.status}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function PurchaseOrderDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading PO...
        </div>
      }
    >
      <PurchaseOrderDetailContent />
    </Suspense>
  );
}
