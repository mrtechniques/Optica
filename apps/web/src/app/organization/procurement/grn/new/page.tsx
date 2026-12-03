'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { procurementApi } from '@/lib/procurement-api';

interface GrnLineInputState {
  receivedQuantity: string;
  acceptedQuantity: string;
  rejectedQuantity: string;
  damagedQuantity: string;
  batchNumber: string;
  manufactureDate: string;
  expiryDate: string;
  rejectionReason: string;
}

function NewGrnContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialPoId = searchParams.get('purchaseOrderId') ?? '';

  const [purchaseOrderId, setPurchaseOrderId] = useState(initialPoId);
  const [deliveryNote, setDeliveryNote] = useState('');
  const [invoiceRef, setInvoiceRef] = useState('');
  const [remarks, setRemarks] = useState('');
  const [lineInputs, setLineInputs] = useState<Record<string, GrnLineInputState>>(
    {},
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { data: poList } = useQuery({
    queryKey: ['procurement', 'pos-receivable'],
    queryFn: () => procurementApi.listPurchaseOrders({ limit: 100 }),
  });

  const receivablePos = (poList?.items ?? []).filter(
    (p) => p.status === 'APPROVED' || p.status === 'PARTIALLY_RECEIVED',
  );

  const { data: selectedPo, isLoading: loadingPo } = useQuery({
    queryKey: ['procurement', 'po-for-grn', purchaseOrderId],
    queryFn: () => procurementApi.getPurchaseOrder(purchaseOrderId),
    enabled: Boolean(purchaseOrderId),
  });

  function getLine(poItemId: string, outstanding: number): GrnLineInputState {
    return (
      lineInputs[poItemId] ?? {
        receivedQuantity: String(outstanding),
        acceptedQuantity: String(outstanding),
        rejectedQuantity: '0',
        damagedQuantity: '0',
        batchNumber: '',
        manufactureDate: '',
        expiryDate: '',
        rejectionReason: '',
      }
    );
  }

  function patchLine(
    poItemId: string,
    outstanding: number,
    patch: Partial<GrnLineInputState>,
  ) {
    setLineInputs((prev) => ({
      ...prev,
      [poItemId]: {
        ...getLine(poItemId, outstanding),
        ...patch,
      },
    }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPo?.items) return;
    setError('');
    setBusy(true);
    try {
      const items = selectedPo.items
        .map((item) => {
          const outstanding = Math.max(
            0,
            Number(item.orderedQuantity) -
              Number(item.receivedQuantity) -
              Number(item.cancelledQuantity),
          );
          if (outstanding <= 0) return null;
          const state = getLine(item.id, outstanding);
          if (Number(state.receivedQuantity || 0) <= 0) return null;
          return {
            purchaseOrderItemId: item.id,
            receivedQuantity: state.receivedQuantity.trim(),
            acceptedQuantity: state.acceptedQuantity.trim(),
            rejectedQuantity: state.rejectedQuantity.trim() || '0',
            damagedQuantity: state.damagedQuantity.trim() || '0',
            ...(state.batchNumber.trim()
              ? { batchNumber: state.batchNumber.trim() }
              : {}),
            ...(state.manufactureDate
              ? { manufactureDate: state.manufactureDate }
              : {}),
            ...(state.expiryDate ? { expiryDate: state.expiryDate } : {}),
            ...(state.rejectionReason.trim()
              ? { rejectionReason: state.rejectionReason.trim() }
              : {}),
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);

      const created = await procurementApi.createGrn({
        purchaseOrderId: selectedPo.id,
        branchId: selectedPo.branchId,
        supplierDeliveryNoteNumber: deliveryNote.trim() || undefined,
        supplierInvoiceReference: invoiceRef.trim() || undefined,
        remarks: remarks.trim() || undefined,
        items,
      });

      router.push(`/organization/procurement/grn/${created.id}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to create GRN',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="New Goods Received Note (GRN)"
      subtitle="Verify physical deliveries against ordered & outstanding quantities. Stock enters branch inventory only when GRN accepted quantities are approved."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'GRN', href: '/organization/procurement/grn' },
        { label: 'New GRN' },
      ]}
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        {error ? <FormAlert variant="error" message={error} /> : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Approved Purchase Order *
            </label>
            <select
              value={purchaseOrderId}
              onChange={(e) => setPurchaseOrderId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select approved PO</option>
              {receivablePos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.purchaseOrderNumber} — {p.supplier.supplierName} ({p.branch.code})
                </option>
              ))}
            </select>
          </div>
          <TextInput
            label="Delivery Note / Challan #"
            value={deliveryNote}
            onChange={(e) => setDeliveryNote(e.target.value)}
          />
          <TextInput
            label="Supplier Invoice Reference"
            value={invoiceRef}
            onChange={(e) => setInvoiceRef(e.target.value)}
          />
        </div>

        {loadingPo ? (
          <div className="flex items-center justify-center py-8 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-teal-700" />
            Loading PO items...
          </div>
        ) : selectedPo ? (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Product / SKU</th>
                  <th className="px-3 py-2.5">Ordered</th>
                  <th className="px-3 py-2.5">Prev. Recv</th>
                  <th className="px-3 py-2.5">Outstanding</th>
                  <th className="px-3 py-2.5">Actual Recv *</th>
                  <th className="px-3 py-2.5 text-emerald-800">Accepted *</th>
                  <th className="px-3 py-2.5 text-rose-700">Rejected / Damaged</th>
                  <th className="px-3 py-2.5">Batch / Expiry</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(selectedPo.items ?? []).map((item) => {
                  const outstanding = Math.max(
                    0,
                    Number(item.orderedQuantity) -
                      Number(item.receivedQuantity) -
                      Number(item.cancelledQuantity),
                  );
                  if (outstanding <= 0) return null;
                  const state = getLine(item.id, outstanding);
                  return (
                    <tr key={item.id}>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-900">
                          {item.product?.name ?? item.description}
                        </div>
                        <div className="font-mono text-slate-500">
                          {item.productVariant?.sku}
                          {item.product?.requiresBatchTracking
                            ? ' • Batch req'
                            : ''}
                          {item.product?.requiresExpiryTracking
                            ? ' • Expiry req'
                            : ''}
                        </div>
                      </td>
                      <td className="px-3 py-3 font-mono">
                        {item.orderedQuantity}
                      </td>
                      <td className="px-3 py-3 font-mono text-slate-600">
                        {item.receivedQuantity}
                      </td>
                      <td className="px-3 py-3 font-mono font-semibold text-amber-800">
                        {outstanding}
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={state.receivedQuantity}
                          onChange={(e) =>
                            patchLine(item.id, outstanding, {
                              receivedQuantity: e.target.value,
                            })
                          }
                          className="w-16 rounded-lg border border-slate-200 px-2 py-1"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <input
                          type="text"
                          value={state.acceptedQuantity}
                          onChange={(e) =>
                            patchLine(item.id, outstanding, {
                              acceptedQuantity: e.target.value,
                            })
                          }
                          className="w-16 rounded-lg border border-emerald-300 bg-emerald-50/40 px-2 py-1 font-semibold"
                        />
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex gap-1">
                          <input
                            type="text"
                            value={state.rejectedQuantity}
                            onChange={(e) =>
                              patchLine(item.id, outstanding, {
                                rejectedQuantity: e.target.value,
                              })
                            }
                            placeholder="Rej"
                            className="w-12 rounded-lg border border-slate-200 px-1.5 py-1"
                          />
                          <input
                            type="text"
                            value={state.damagedQuantity}
                            onChange={(e) =>
                              patchLine(item.id, outstanding, {
                                damagedQuantity: e.target.value,
                              })
                            }
                            placeholder="Dmg"
                            className="w-12 rounded-lg border border-slate-200 px-1.5 py-1"
                          />
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col gap-1">
                          <input
                            type="text"
                            value={state.batchNumber}
                            onChange={(e) =>
                              patchLine(item.id, outstanding, {
                                batchNumber: e.target.value,
                              })
                            }
                            placeholder="Batch #"
                            className="w-28 rounded-lg border border-slate-200 px-2 py-1"
                          />
                          <input
                            type="date"
                            value={state.expiryDate}
                            onChange={(e) =>
                              patchLine(item.id, outstanding, {
                                expiryDate: e.target.value,
                              })
                            }
                            className="w-28 rounded-lg border border-slate-200 px-1.5 py-1"
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}

        <TextInput
          label="GRN Remarks"
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
        />

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <Link
            href="/organization/procurement/grn"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={busy || !selectedPo}
            className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {busy ? 'Creating...' : 'Create Draft GRN'}
          </button>
        </div>
      </form>
    </WorkspaceShell>
  );
}

export default function NewGrnPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading GRN builder...
        </div>
      }
    >
      <NewGrnContent />
    </Suspense>
  );
}
