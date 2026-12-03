'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  XCircle,
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { orgApi } from '@/lib/org-api';
import { procurementApi } from '@/lib/procurement-api';

function GrnDetailContent() {
  const params = useParams<{ grnId: string }>();
  const grnId = params.grnId;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showReject, setShowReject] = useState(false);

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: grn, isLoading } = useQuery({
    queryKey: ['procurement', 'grn', grnId],
    queryFn: () => procurementApi.getGrn(grnId),
    enabled: Boolean(grnId),
  });

  const permissions = new Set(context?.permissions ?? []);
  const isOwner = Boolean(context?.isOwner);
  const canInspect =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_INSPECT_GRN);
  const canAccept =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_ACCEPT_GRN);
  const canReject =
    isOwner || permissions.has(OPTICA_PERMISSIONS.PROCUREMENT_REJECT_GRN);

  async function runAction(fn: () => Promise<unknown>, msg: string) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await fn();
      setSuccess(msg);
      setShowReject(false);
      await queryClient.invalidateQueries({
        queryKey: ['procurement', 'grn', grnId],
      });
      await queryClient.invalidateQueries({ queryKey: ['procurement'] });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'GRN action failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title={grn ? grn.grnNumber : 'GRN Details'}
      subtitle={
        grn
          ? `${grn.supplier.supplierName} • PO ${grn.purchaseOrder.purchaseOrderNumber} • ${grn.status}`
          : 'Loading GRN inspection record...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'GRN', href: '/organization/procurement/grn' },
        { label: grn?.grnNumber ?? 'Detail' },
      ]}
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading GRN...
        </div>
      ) : grn ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">Status</div>
                <div className="font-semibold text-slate-900">{grn.status}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Branch</div>
                <div className="font-medium text-slate-900">
                  {grn.branch.name}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Received Date</div>
                <div>{new Date(grn.receivedDate).toLocaleDateString()}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Challan / Inv Ref</div>
                <div className="font-mono text-xs">
                  {grn.supplierDeliveryNoteNumber ?? '—'} /{' '}
                  {grn.supplierInvoiceReference ?? '—'}
                </div>
              </div>
            </div>

            {(grn.status === 'DRAFT' || grn.status === 'PENDING_INSPECTION') ? (
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {grn.status === 'DRAFT' && canInspect ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () => procurementApi.submitGrn(grn.id),
                        'GRN moved to PENDING_INSPECTION.',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    Submit for Inspection
                  </button>
                ) : null}

                {canAccept ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () =>
                          procurementApi.acceptGrn(grn.id, {
                            idempotencyKey: `ui-accept-${grn.id}`,
                          }),
                        'GRN accepted: accepted quantities posted to branch inventory & WAC ledger.',
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Accept into Inventory
                  </button>
                ) : null}

                {canReject ? (
                  <button
                    type="button"
                    onClick={() => setShowReject((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject GRN
                  </button>
                ) : null}
              </div>
            ) : null}

            {showReject ? (
              <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
                <div className="min-w-[240px] flex-1">
                  <TextInput
                    label="Rejection Reason *"
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || rejectReason.trim().length < 3}
                  onClick={() =>
                    runAction(
                      () =>
                        procurementApi.rejectGrn(grn.id, rejectReason.trim()),
                      'GRN rejected without modifying inventory.',
                    )
                  }
                  className="rounded-xl bg-rose-700 px-4 py-2 text-xs font-medium text-white"
                >
                  Confirm Reject
                </button>
              </div>
            ) : null}
          </div>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-900">
              Inspected Line Items
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Product / SKU</th>
                    <th className="px-4 py-2.5">Received</th>
                    <th className="px-4 py-2.5 text-emerald-800">Accepted</th>
                    <th className="px-4 py-2.5 text-rose-700">Rejected / Damaged</th>
                    <th className="px-4 py-2.5">Unit Cost</th>
                    <th className="px-4 py-2.5">Batch / Expiry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(grn.items ?? []).map((item) => (
                    <tr key={item.id}>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {item.product?.name}
                        </div>
                        <div className="font-mono text-slate-500">
                          {item.productVariant?.sku} • {item.unit} (x
                          {item.unitConversionFactor})
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {item.receivedQuantity}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-emerald-700">
                        {item.acceptedQuantity}
                      </td>
                      <td className="px-4 py-3 font-mono text-rose-700">
                        Rej {item.rejectedQuantity} / Dmg {item.damagedQuantity}
                      </td>
                      <td className="px-4 py-3">₹{item.purchaseUnitCost}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {item.batchNumber ?? '—'}
                        {item.expiryDate
                          ? ` (Exp ${new Date(item.expiryDate).toLocaleDateString()})`
                          : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function GrnDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading GRN...
        </div>
      }
    >
      <GrnDetailContent />
    </Suspense>
  );
}
