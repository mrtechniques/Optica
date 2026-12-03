'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Check,
  Loader2,
  PackageCheck,
  Send,
  Truck,
  XCircle,
} from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

const LIFECYCLE = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'DISPATCHED',
  'RECEIVED',
];

function TransferDetailContent() {
  const params = useParams<{ transferId: string }>();
  const transferId = params.transferId;
  const queryClient = useQueryClient();

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [cancelReason, setCancelReason] = useState('');
  const [showCancel, setShowCancel] = useState(false);
  const [receiveQtyMap, setReceiveQtyMap] = useState<Record<string, string>>({});
  const [damagedQtyMap, setDamagedQtyMap] = useState<Record<string, string>>({});
  const [receiveNotes, setReceiveNotes] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });

  const { data: transfer, isLoading } = useQuery({
    queryKey: ['inventory', 'transfer', transferId],
    queryFn: () => inventoryApi.getTransfer(transferId),
    enabled: Boolean(transferId),
  });

  const permissions = new Set(context?.permissions ?? []);
  const isOwner = Boolean(context?.isOwner);
  const canCreate =
    isOwner ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_CREATE) ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER);
  const canApprove =
    isOwner ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_APPROVE) ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER);
  const canDispatch =
    isOwner ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_DISPATCH) ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER);
  const canReceive =
    isOwner ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER_RECEIVE) ||
    permissions.has(OPTICA_PERMISSIONS.INVENTORY_TRANSFER);

  async function runAction(
    fn: () => Promise<unknown>,
    message: string,
  ) {
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await fn();
      setSuccess(message);
      await queryClient.invalidateQueries({
        queryKey: ['inventory', 'transfer', transferId],
      });
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Transfer action failed',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleReceive(e: React.FormEvent) {
    e.preventDefault();
    if (!transfer?.items) return;
    const payloadItems = transfer.items
      .map((item) => {
        const remaining = Math.max(
          0,
          Number(item.dispatchedQuantity) -
            Number(item.receivedQuantity) -
            Number(item.damagedQuantity),
        );
        const rec = receiveQtyMap[item.id] ?? String(remaining);
        const dmg = damagedQtyMap[item.id] ?? '0';
        return {
          itemId: item.id,
          receivedQuantity: rec,
          damagedQuantity: dmg,
        };
      })
      .filter(
        (row) =>
          Number(row.receivedQuantity) > 0 || Number(row.damagedQuantity) > 0,
      );

    await runAction(
      () =>
        inventoryApi.receiveTransfer(transfer.id, {
          items: payloadItems,
          notes: receiveNotes.trim() || undefined,
        }),
      'Transfer receipt recorded into destination branch inventory.',
    );
  }

  return (
    <WorkspaceShell
      title={transfer ? transfer.transferNumber : 'Stock Transfer'}
      subtitle={
        transfer
          ? `${transfer.sourceBranch.name} -> ${transfer.destinationBranch.name} • ${transfer.status}`
          : 'Loading transfer workflow...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Transfers', href: '/organization/inventory/transfers' },
        { label: transfer?.transferNumber ?? 'Detail' },
      ]}
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading transfer...
        </div>
      ) : transfer ? (
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-900">
                <span>{transfer.sourceBranch.name}</span>
                <ArrowLeftRight className="h-4 w-4 text-teal-700" />
                <span>{transfer.destinationBranch.name}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {LIFECYCLE.map((step) => {
                  const active =
                    step === transfer.status ||
                    (transfer.status === 'PARTIALLY_RECEIVED' &&
                      step === 'DISPATCHED');
                  return (
                    <span
                      key={step}
                      className={`rounded-full px-3 py-1 text-xs font-medium ${
                        active
                          ? 'bg-teal-700 text-white'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {step}
                    </span>
                  );
                })}
                {transfer.status === 'CANCELLED' ? (
                  <span className="rounded-full bg-rose-100 px-3 py-1 text-xs font-medium text-rose-700">
                    CANCELLED
                  </span>
                ) : null}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
              {transfer.status === 'DRAFT' && canCreate ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => inventoryApi.submitTransfer(transfer.id),
                      'Transfer submitted for approval.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-60"
                >
                  <Send className="h-3.5 w-3.5" />
                  Submit for Approval
                </button>
              ) : null}

              {(transfer.status === 'PENDING_APPROVAL' ||
                transfer.status === 'DRAFT') &&
              canApprove ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => inventoryApi.approveTransfer(transfer.id),
                      'Transfer approved.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-sky-800 disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  Approve Transfer
                </button>
              ) : null}

              {transfer.status === 'APPROVED' && canDispatch ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () => inventoryApi.dispatchTransfer(transfer.id),
                      'Stock dispatched from source branch.',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  <Truck className="h-3.5 w-3.5" />
                  Dispatch Stock
                </button>
              ) : null}

              {(transfer.status === 'DRAFT' ||
                transfer.status === 'PENDING_APPROVAL' ||
                transfer.status === 'APPROVED') &&
              canApprove ? (
                <button
                  type="button"
                  onClick={() => setShowCancel((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel Transfer
                </button>
              ) : null}
            </div>

            {showCancel ? (
              <div className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
                <div className="min-w-[240px] flex-1">
                  <TextInput
                    label="Cancellation Reason *"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="Requisition withdrawn"
                  />
                </div>
                <button
                  type="button"
                  disabled={busy || cancelReason.trim().length < 2}
                  onClick={() =>
                    runAction(
                      () =>
                        inventoryApi.cancelTransfer(
                          transfer.id,
                          cancelReason.trim(),
                        ),
                      'Transfer cancelled.',
                    )
                  }
                  className="rounded-xl bg-rose-700 px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60"
                >
                  Confirm Cancel
                </button>
              </div>
            ) : null}
          </div>

          <form
            onSubmit={handleReceive}
            className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Transfer Items
              </h2>
              {(transfer.status === 'DISPATCHED' ||
                transfer.status === 'PARTIALLY_RECEIVED') &&
              canReceive ? (
                <span className="inline-flex items-center gap-1 text-xs font-medium text-teal-800">
                  <PackageCheck className="h-4 w-4" />
                  Enter received / damaged quantities below
                </span>
              ) : null}
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Product / SKU</th>
                    <th className="px-4 py-3">Requested</th>
                    <th className="px-4 py-3">Dispatched</th>
                    <th className="px-4 py-3">Already Received</th>
                    <th className="px-4 py-3">Damaged / Short</th>
                    {(transfer.status === 'DISPATCHED' ||
                      transfer.status === 'PARTIALLY_RECEIVED') &&
                    canReceive ? (
                      <>
                        <th className="px-4 py-3">Receive Now</th>
                        <th className="px-4 py-3">Damaged Now</th>
                      </>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(transfer.items ?? []).map((item) => {
                    const remaining = Math.max(
                      0,
                      Number(item.dispatchedQuantity) -
                        Number(item.receivedQuantity) -
                        Number(item.damagedQuantity),
                    );
                    const recVal = receiveQtyMap[item.id] ?? String(remaining);
                    const dmgVal = damagedQtyMap[item.id] ?? '0';
                    return (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {item.variant.product.name}
                          </div>
                          <div className="font-mono text-xs text-slate-500">
                            {item.variant.sku} • {item.variant.variantName}
                            {item.batch
                              ? ` • Lot ${item.batch.batchNumber}`
                              : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {item.requestedQuantity}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium">
                          {item.dispatchedQuantity}
                        </td>
                        <td className="px-4 py-3 text-xs text-emerald-700">
                          {item.receivedQuantity}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600">
                          Dmg {item.damagedQuantity} / Short{' '}
                          {item.shortageQuantity}
                        </td>
                        {(transfer.status === 'DISPATCHED' ||
                          transfer.status === 'PARTIALLY_RECEIVED') &&
                        canReceive ? (
                          <>
                            <td className="px-4 py-3">
                              <input
                                type="text"
                                value={recVal}
                                onChange={(e) =>
                                  setReceiveQtyMap((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                              />
                            </td>
                            <td className="px-4 py-3">
                              <input
                                type="text"
                                value={dmgVal}
                                onChange={(e) =>
                                  setDamagedQtyMap((prev) => ({
                                    ...prev,
                                    [item.id]: e.target.value,
                                  }))
                                }
                                className="w-20 rounded-lg border border-slate-200 px-2 py-1 text-xs"
                              />
                            </td>
                          </>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {(transfer.status === 'DISPATCHED' ||
              transfer.status === 'PARTIALLY_RECEIVED') &&
            canReceive ? (
              <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200 bg-slate-50 px-5 py-4">
                <div className="min-w-[240px] flex-1">
                  <TextInput
                    label="Receipt Notes"
                    value={receiveNotes}
                    onChange={(e) => setReceiveNotes(e.target.value)}
                    placeholder="Verified intact at destination"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <PackageCheck className="h-3.5 w-3.5" />
                  {busy ? 'Receiving...' : 'Confirm Receipt'}
                </button>
              </div>
            ) : null}
          </form>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function TransferDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading transfer...
        </div>
      }
    >
      <TransferDetailContent />
    </Suspense>
  );
}
