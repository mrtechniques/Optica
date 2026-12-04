'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { salesApi } from '@/lib/sales-api';

function NewSalesReturnInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSaleId = searchParams.get('saleId') ?? '';

  const [saleId, setSaleId] = useState(initialSaleId);
  const [reason, setReason] = useState('CUSTOMER_CHANGED_MIND');
  const [reasonDetails, setReasonDetails] = useState('');
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [restockable, setRestockable] = useState<Record<string, boolean>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: salesList } = useQuery({
    queryKey: ['sales', 'for-return'],
    queryFn: () => salesApi.listSales({ status: 'COMPLETED', limit: 30 }),
  });

  const { data: selectedSale } = useQuery({
    queryKey: ['sales', 'detail', saleId],
    queryFn: () => salesApi.getSale(saleId),
    enabled: Boolean(saleId),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const items = (selectedSale?.items ?? [])
        .filter((item) => Number(quantities[String(item.id)] || 0) > 0)
        .map((item) => ({
          saleItemId: String(item.id),
          quantity: Number(quantities[String(item.id)]),
          isRestockable: restockable[String(item.id)] ?? true,
        }));
      if (items.length === 0) {
        throw new Error('Select at least one item quantity to return');
      }
      return salesApi.createReturn({
        saleId,
        reason,
        reasonDetails: reasonDetails || null,
        items,
      });
    },
    onSuccess: (ret) => {
      router.push(`/organization/sales/returns/${ret.id}`);
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to create return',
      );
    },
  });

  return (
    <WorkspaceShell
      title="New Sales Return"
      subtitle="Select a completed sale and specify returned item quantities."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Sales', href: '/organization/sales' },
        { label: 'Returns', href: '/organization/sales/returns' },
        { label: 'New' },
      ]}
    >
      <div className="space-y-6 max-w-3xl">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Select Completed Sale
            </label>
            <select
              value={saleId}
              onChange={(e) => setSaleId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Choose a sale...</option>
              {(salesList?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.saleNumber} — {s.customer?.displayName ?? s.walkInName ?? 'Walk-in'} (₹
                  {Number(s.grandTotal).toFixed(2)})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Return Reason
              </label>
              <select
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="CUSTOMER_CHANGED_MIND">Customer Changed Mind</option>
                <option value="DEFECTIVE">Defective</option>
                <option value="WRONG_ITEM">Wrong Item</option>
                <option value="SIZE_FIT_ISSUE">Size / Fit Issue</option>
                <option value="EXCHANGE">Exchange</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Details
              </label>
              <input
                type="text"
                value={reasonDetails}
                onChange={(e) => setReasonDetails(e.target.value)}
                placeholder="Optional remarks"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {selectedSale && (
            <div className="space-y-3 pt-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Items in {selectedSale.saleNumber}
              </h3>
              {selectedSale.items.map((item) => {
                const itemId = String(item.id);
                const maxQty =
                  Number(item.quantity) - Number(item.returnedQuantity ?? 0);
                return (
                  <div
                    key={itemId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium text-slate-900">
                        {String(item.productNameSnapshot)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Sold: {String(item.quantity)} • Max Returnable: {maxQty}
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <label className="flex items-center gap-1 text-xs">
                        <input
                          type="checkbox"
                          checked={restockable[itemId] ?? true}
                          onChange={(e) =>
                            setRestockable((prev) => ({
                              ...prev,
                              [itemId]: e.target.checked,
                            }))
                          }
                        />
                        Restock
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={maxQty}
                        placeholder="0"
                        value={quantities[itemId] ?? ''}
                        onChange={(e) =>
                          setQuantities((prev) => ({
                            ...prev,
                            [itemId]: e.target.value,
                          }))
                        }
                        className="w-20 rounded border border-slate-300 px-2 py-1 text-sm"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="button"
            disabled={!saleId || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Create Return Draft
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}

export default function NewSalesReturnPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <NewSalesReturnInner />
    </Suspense>
  );
}
