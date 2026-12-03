'use client';

import { PURCHASE_RETURN_CONDITIONS } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';
import { procurementApi, suppliersApi } from '@/lib/procurement-api';

export default function NewPurchaseReturnPage() {
  const router = useRouter();
  const [branchId, setBranchId] = useState('');
  const [supplierId, setSupplierId] = useState('');
  const [grnId, setGrnId] = useState('');
  const [reason, setReason] = useState('');
  const [variantId, setVariantId] = useState('');
  const [productId, setProductId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitCost, setUnitCost] = useState('0.00');
  const [condition, setCondition] = useState('DEFECTIVE');
  const [itemReason, setItemReason] = useState('Defective stock return');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data: suppliersPage } = useQuery({
    queryKey: ['suppliers', 'for-return'],
    queryFn: () => suppliersApi.list({ limit: 100 }),
  });
  const { data: grnsPage } = useQuery({
    queryKey: ['procurement', 'grns-for-return', supplierId],
    queryFn: () =>
      procurementApi.listGrns({
        supplierId: supplierId || undefined,
        limit: 100,
      }),
    enabled: Boolean(supplierId),
  });
  const { data: productsPage } = useQuery({
    queryKey: ['catalog', 'products-for-return'],
    queryFn: () => catalogApi.listProducts({ limit: 100 }),
  });

  const activeBranch = branchId || context?.activeBranchId || '';
  const variants = (productsPage?.items ?? []).flatMap((p) =>
    p.variants.map((v) => ({
      productId: p.id,
      variantId: v.id,
      label: `${p.name} — ${v.variantName} (${v.sku})`,
      purchaseCost: v.purchaseCost,
    })),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const created = await procurementApi.createReturn({
        branchId: activeBranch || undefined,
        supplierId,
        ...(grnId ? { grnId } : {}),
        reason: reason.trim(),
        items: [
          {
            productId,
            productVariantId: variantId,
            quantity: quantity.trim(),
            unitCost: unitCost.trim(),
            condition,
            reason: itemReason.trim(),
          },
        ],
      });
      router.push(`/organization/procurement/returns/${created.id}`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to create purchase return',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="New Purchase Return"
      subtitle="Create a draft return against branch stock and optional accepted GRN. Stock is deducted only upon authorized dispatch."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Procurement', href: '/organization/procurement' },
        { label: 'Returns', href: '/organization/procurement/returns' },
        { label: 'New' },
      ]}
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
      >
        {error ? <FormAlert variant="error" message={error} /> : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Branch *
            </label>
            <select
              value={activeBranch}
              onChange={(e) => setBranchId(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select branch</option>
              {(orgBranches?.branches ?? [])
                .filter((b) => b.isActive)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Supplier *
            </label>
            <select
              value={supplierId}
              onChange={(e) => {
                setSupplierId(e.target.value);
                setGrnId('');
              }}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select supplier</option>
              {(suppliersPage?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.supplierName}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Referenced GRN (optional)
            </label>
            <select
              value={grnId}
              onChange={(e) => setGrnId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">No specific GRN</option>
              {(grnsPage?.items ?? [])
                .filter(
                  (g) =>
                    g.status === 'ACCEPTED' || g.status === 'PARTIALLY_ACCEPTED',
                )
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.grnNumber} (PO {g.purchaseOrder.purchaseOrderNumber})
                  </option>
                ))}
            </select>
          </div>
        </div>

        <TextInput
          label="Return Reason *"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Manufacturing defect found on optical frames"
          required
        />

        <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-700">
              SKU Variant *
            </label>
            <select
              value={variantId}
              onChange={(e) => {
                const vId = e.target.value;
                const found = variants.find((v) => v.variantId === vId);
                setVariantId(vId);
                if (found) {
                  setProductId(found.productId);
                  setUnitCost(found.purchaseCost);
                }
              }}
              required
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <option value="">Select variant</option>
              {variants.map((v) => (
                <option key={v.variantId} value={v.variantId}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <TextInput
            label="Quantity *"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            required
          />
          <TextInput
            label="Unit Cost *"
            value={unitCost}
            onChange={(e) => setUnitCost(e.target.value)}
            required
          />
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700">
              Condition
            </label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              {PURCHASE_RETURN_CONDITIONS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-5">
            <TextInput
              label="Item Reason *"
              value={itemReason}
              onChange={(e) => setItemReason(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <Link
            href="/organization/procurement/returns"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {busy ? 'Creating...' : 'Create Return'}
          </button>
        </div>
      </form>
    </WorkspaceShell>
  );
}
