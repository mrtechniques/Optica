'use client';

import { BATCH_STATUSES } from '@optica/validators';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Loader2, Plus } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi, inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function InventoryBatchesPage() {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [status, setStatus] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [newBranchId, setNewBranchId] = useState('');
  const [variantId, setVariantId] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [mfgDate, setMfgDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [qtyReceived, setQtyReceived] = useState('');
  const [purchaseCost, setPurchaseCost] = useState('');
  const [syncStock, setSyncStock] = useState(true);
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
    queryKey: ['catalog', 'products-for-batches'],
    queryFn: () => catalogApi.listProducts({ limit: 100 }),
  });

  const activeBranch = branchId || context?.activeBranchId || '';

  const { data: batchPage, isLoading } = useQuery({
    queryKey: ['inventory', 'batches', activeBranch, status],
    queryFn: () =>
      inventoryApi.listBatches({
        branchId: activeBranch || undefined,
        status: status || undefined,
        limit: 50,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canManage =
    context?.isOwner || permissions.has('inventory.manage_batches');

  const variantOptions = (products?.items ?? []).flatMap((p) =>
    p.variants.map((v) => ({
      id: v.id,
      label: `${p.name} — ${v.variantName} (${v.sku})`,
      purchaseCost: v.purchaseCost,
    })),
  );

  async function handleCreateBatch(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await inventoryApi.createBatch({
        branchId: newBranchId || activeBranch || undefined,
        variantId,
        batchNumber: batchNumber.trim(),
        manufacturingDate: mfgDate || undefined,
        expiryDate: expiryDate || undefined,
        quantityReceived: qtyReceived.trim(),
        purchaseCost: purchaseCost.trim() || undefined,
        syncOpeningStock: syncStock,
      });
      setBatchNumber('');
      setQtyReceived('');
      setShowCreate(false);
      setSuccess('Batch registered.');
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to create batch',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Batch & Expiry Control"
      subtitle="Manage lot numbers and expiry dates for contact lenses, solutions, and eye care consumables."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Batches' },
      ]}
      actions={
        canManage ? (
          <button
            type="button"
            onClick={() => {
              setShowCreate((v) => !v);
              setNewBranchId(activeBranch);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Register Batch
          </button>
        ) : null
      }
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {showCreate ? (
        <form
          onSubmit={handleCreateBatch}
          className="mb-6 rounded-2xl border border-teal-200 bg-white p-5 shadow-sm"
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Branch *
              </label>
              <select
                value={newBranchId || activeBranch}
                onChange={(e) => setNewBranchId(e.target.value)}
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
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Product Variant / SKU *
              </label>
              <select
                value={variantId}
                onChange={(e) => {
                  const id = e.target.value;
                  setVariantId(id);
                  const found = variantOptions.find((v) => v.id === id);
                  if (found) setPurchaseCost(found.purchaseCost);
                }}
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
            <TextInput
              label="Batch / Lot Number *"
              value={batchNumber}
              onChange={(e) => setBatchNumber(e.target.value)}
              placeholder="CL-LOT-2026-09"
              required
            />
            <TextInput
              label="Quantity Received *"
              value={qtyReceived}
              onChange={(e) => setQtyReceived(e.target.value)}
              placeholder="20"
              required
            />
            <TextInput
              label="Unit Cost"
              value={purchaseCost}
              onChange={(e) => setPurchaseCost(e.target.value)}
            />
            <TextInput
              label="Manufacturing Date"
              type="date"
              value={mfgDate}
              onChange={(e) => setMfgDate(e.target.value)}
            />
            <TextInput
              label="Expiry Date"
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
            />
            <label className="flex items-center gap-2 pt-6 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={syncStock}
                onChange={(e) => setSyncStock(e.target.checked)}
              />
              Add to branch opening stock ledger
            </label>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save Batch'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
        <select
          value={activeBranch}
          onChange={(e) => setBranchId(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Authorized Branches</option>
          {(orgBranches?.branches ?? []).map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.code})
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All batch statuses</option>
          {BATCH_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Lot / Batch</th>
                <th className="px-4 py-3">Product / SKU</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Available</th>
                <th className="px-4 py-3">Expiry</th>
                <th className="px-4 py-3">Saleable Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading batches...
                  </td>
                </tr>
              ) : (batchPage?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                    No batches found.
                  </td>
                </tr>
              ) : (
                batchPage?.items.map((b) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      <CalendarClock className="mr-1 inline h-3.5 w-3.5 text-teal-700" />
                      {b.batchNumber}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {b.variant.product.name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {b.variant.sku}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {b.branch.name}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-slate-900">
                      {b.quantityAvailable} / {b.quantityReceived}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {b.expiryDate
                        ? new Date(b.expiryDate).toLocaleDateString()
                        : 'No expiry'}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          b.computedStatus === 'EXPIRED'
                            ? 'bg-rose-50 text-rose-700'
                            : b.computedStatus === 'EXPIRING_SOON'
                              ? 'bg-amber-50 text-amber-700'
                              : b.isSaleable
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {b.computedStatus}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </WorkspaceShell>
  );
}
