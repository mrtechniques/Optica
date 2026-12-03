'use client';

import { ADJUSTMENT_TYPES } from '@optica/validators';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi, inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function StockAdjustmentsPage() {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [adjustmentType, setAdjustmentType] = useState<string>('INCREASE');
  const [quantity, setQuantity] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data: products } = useQuery({
    queryKey: ['catalog', 'products-for-adjust'],
    queryFn: () => catalogApi.listProducts({ limit: 100 }),
  });

  const activeBranch = branchId || context?.activeBranchId || '';

  const { data: adjustments } = useQuery({
    queryKey: ['inventory', 'adjustments', activeBranch],
    queryFn: () => inventoryApi.listAdjustments(activeBranch || undefined),
  });

  const variantOptions = (products?.items ?? []).flatMap((p) =>
    p.variants.map((v) => ({
      id: v.id,
      label: `${p.name} — ${v.variantName} (${v.sku})`,
    })),
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await inventoryApi.createAdjustment({
        branchId: activeBranch || undefined,
        variantId,
        adjustmentType,
        quantity: quantity.trim(),
        unitCost: unitCost.trim() || undefined,
        reason: reason.trim(),
        notes: notes.trim() || undefined,
      });
      setQuantity('');
      setReason('');
      setNotes('');
      setSuccess('Stock adjustment posted and recorded in ledger.');
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to create stock adjustment',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Stock Adjustments"
      subtitle="Post cycle-count variances, damage write-offs, expiry removals, or stock corrections with mandatory audit reasons."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Adjustments' },
      ]}
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <form
          onSubmit={handleSubmit}
          className="h-fit rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-teal-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              New Stock Adjustment
            </h2>
          </div>

          <div className="mt-4 space-y-3">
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
                {(orgBranches?.branches ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Variant / SKU *
              </label>
              <select
                value={variantId}
                onChange={(e) => setVariantId(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select variant</option>
                {variantOptions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Adjustment Type *
              </label>
              <select
                value={adjustmentType}
                onChange={(e) => setAdjustmentType(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                {ADJUSTMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <TextInput
              label={
                adjustmentType === 'CORRECTION'
                  ? 'Target On-Hand Quantity *'
                  : 'Quantity Delta *'
              }
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              placeholder="5"
              required
            />

            <TextInput
              label="Unit Cost (optional for inbound)"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              placeholder="1200.00"
            />

            <TextInput
              label="Reason *"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Physical cycle count variance"
              required
            />

            <TextInput
              label="Notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="mt-4 w-full rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {busy ? 'Posting...' : 'Apply Adjustment'}
          </button>
        </form>

        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="border-b border-slate-200 bg-slate-50 px-5 py-3.5 text-sm font-semibold text-slate-900">
            Recent Adjustments
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">SKU</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Change</th>
                  <th className="px-4 py-3">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(adjustments ?? []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-10 text-center text-slate-500"
                    >
                      No adjustments posted yet.
                    </td>
                  </tr>
                ) : (
                  (adjustments ?? []).map((adj) => (
                    <tr key={adj.id}>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(adj.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {adj.variant.product.name}
                        </div>
                        <div className="font-mono text-xs text-slate-500">
                          {adj.variant.sku} • {adj.branch.code}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {adj.adjustmentType}
                      </td>
                      <td className="px-4 py-3 text-xs">
                        {adj.previousQuantity} →{' '}
                        <strong>{adj.adjustedQuantity}</strong> (
                        {adj.difference})
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {adj.reason}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </WorkspaceShell>
  );
}
