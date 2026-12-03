'use client';

import { PRODUCT_TYPES } from '@optica/validators';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi, inventoryApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

export default function InventoryStockPage() {
  const queryClient = useQueryClient();
  const [branchId, setBranchId] = useState('');
  const [search, setSearch] = useState('');
  const [productType, setProductType] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [page, setPage] = useState(1);

  const [showOpening, setShowOpening] = useState(false);
  const [openBranchId, setOpenBranchId] = useState('');
  const [openVariantId, setOpenVariantId] = useState('');
  const [openQty, setOpenQty] = useState('');
  const [openCost, setOpenCost] = useState('');
  const [openReorder, setOpenReorder] = useState('');
  const [openMinStock, setOpenMinStock] = useState('');
  const [openBatchNum, setOpenBatchNum] = useState('');
  const [openExpiry, setOpenExpiry] = useState('');
  const [openBusy, setOpenBusy] = useState(false);
  const [openError, setOpenError] = useState('');
  const [openSuccess, setOpenSuccess] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });
  const { data: productPage } = useQuery({
    queryKey: ['catalog', 'products-for-stock'],
    queryFn: () => catalogApi.listProducts({ limit: 100 }),
  });

  const activeFilterBranch = branchId || context?.activeBranchId || '';

  const { data: stockPage, isLoading, error } = useQuery({
    queryKey: [
      'inventory',
      'stock',
      activeFilterBranch,
      search,
      productType,
      lowOnly,
      page,
    ],
    queryFn: () =>
      inventoryApi.listStock({
        branchId: activeFilterBranch || undefined,
        q: search.trim() || undefined,
        productType: productType || undefined,
        lowStockOnly: lowOnly ? true : undefined,
        page,
        limit: 20,
      }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canWrite =
    context?.isOwner ||
    permissions.has('inventory.adjust') ||
    permissions.has('inventory.write');

  const variants = (productPage?.items ?? []).flatMap((p) =>
    p.variants.map((v) => ({
      id: v.id,
      label: `${p.name} — ${v.variantName} (${v.sku})`,
      purchaseCost: v.purchaseCost,
      requiresBatch: p.requiresBatchTracking,
      requiresExpiry: p.requiresExpiryTracking,
    })),
  );

  async function handleOpeningSubmit(e: React.FormEvent) {
    e.preventDefault();
    setOpenError('');
    setOpenSuccess('');
    setOpenBusy(true);
    try {
      await inventoryApi.recordOpeningStock({
        branchId: openBranchId || activeFilterBranch || undefined,
        variantId: openVariantId,
        quantity: openQty.trim(),
        unitCost: openCost.trim() || undefined,
        reorderLevel: openReorder.trim() || undefined,
        minimumStock: openMinStock.trim() || undefined,
        batchNumber: openBatchNum.trim() || undefined,
        expiryDate: openExpiry || undefined,
      });
      setOpenQty('');
      setOpenCost('');
      setOpenBatchNum('');
      setOpenExpiry('');
      setShowOpening(false);
      setOpenSuccess('Opening stock recorded and posted to movement ledger.');
      await queryClient.invalidateQueries({ queryKey: ['inventory'] });
    } catch (err) {
      setOpenError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to record opening stock',
      );
    } finally {
      setOpenBusy(false);
    }
  }

  return (
    <WorkspaceShell
      title="Branch Stock Levels"
      subtitle="View on-hand, reserved, and available stock across authorized branches and record opening inventory."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Inventory', href: '/organization/inventory' },
        { label: 'Stock' },
      ]}
      actions={
        canWrite ? (
          <button
            type="button"
            onClick={() => {
              setShowOpening((v) => !v);
              setOpenBranchId(activeFilterBranch);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-teal-800"
          >
            <Plus className="h-3.5 w-3.5" />
            Record Opening Stock
          </button>
        ) : null
      }
    >
      {openSuccess ? <FormAlert variant="success" message={openSuccess} /> : null}
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      {showOpening ? (
        <form
          onSubmit={handleOpeningSubmit}
          className="mb-6 rounded-2xl border border-teal-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-sm font-semibold text-slate-900">
            Record Opening Stock
          </h2>
          {openError ? (
            <div className="mt-3">
              <FormAlert variant="error" message={openError} />
            </div>
          ) : null}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">
                Branch *
              </label>
              <select
                value={openBranchId || activeFilterBranch}
                onChange={(e) => setOpenBranchId(e.target.value)}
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
                value={openVariantId}
                onChange={(e) => {
                  const id = e.target.value;
                  setOpenVariantId(id);
                  const found = variants.find((v) => v.id === id);
                  if (found) setOpenCost(found.purchaseCost);
                }}
                required
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">Select product variant</option>
                {variants.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <TextInput
              label="Opening Quantity *"
              value={openQty}
              onChange={(e) => setOpenQty(e.target.value)}
              placeholder="10"
              required
            />
            <TextInput
              label="Unit Cost (INR)"
              value={openCost}
              onChange={(e) => setOpenCost(e.target.value)}
              placeholder="1200.00"
            />
            <TextInput
              label="Reorder Level"
              value={openReorder}
              onChange={(e) => setOpenReorder(e.target.value)}
              placeholder="5"
            />
            <TextInput
              label="Minimum Stock"
              value={openMinStock}
              onChange={(e) => setOpenMinStock(e.target.value)}
              placeholder="2"
            />
            <TextInput
              label="Batch / Lot Number (if tracked)"
              value={openBatchNum}
              onChange={(e) => setOpenBatchNum(e.target.value)}
              placeholder="LOT-2026-01"
            />
            <TextInput
              label="Expiry Date (if tracked)"
              type="date"
              value={openExpiry}
              onChange={(e) => setOpenExpiry(e.target.value)}
            />
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowOpening(false)}
              className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={openBusy}
              className="rounded-xl bg-teal-700 px-4 py-2 text-xs font-medium text-white disabled:opacity-60"
            >
              {openBusy ? 'Posting...' : 'Post Opening Stock'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="mb-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search SKU, barcode, product..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm"
          />
        </div>
        <select
          value={activeFilterBranch}
          onChange={(e) => {
            setBranchId(e.target.value);
            setPage(1);
          }}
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
          value={productType}
          onChange={(e) => {
            setProductType(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
        >
          <option value="">All product types</option>
          {PRODUCT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 px-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={lowOnly}
            onChange={(e) => {
              setLowOnly(e.target.checked);
              setPage(1);
            }}
          />
          Low / out-of-stock only
        </label>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Product / Variant</th>
                <th className="px-4 py-3">On Hand</th>
                <th className="px-4 py-3">Reserved</th>
                <th className="px-4 py-3">Available</th>
                <th className="px-4 py-3">Reorder</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-teal-700" />
                    Loading branch stock...
                  </td>
                </tr>
              ) : (stockPage?.items.length ?? 0) === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500">
                    No inventory records match these filters.
                  </td>
                </tr>
              ) : (
                stockPage?.items.map((row) => (
                  <tr key={row.id}>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-900">
                        {row.branch.name}
                      </div>
                      <div className="font-mono text-slate-500">
                        {row.branch.code}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">
                        {row.variant.product.name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {row.variant.sku} • {row.variant.variantName}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">
                      {row.quantityOnHand} {row.variant.product.inventoryUnit}
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      {row.reservedQuantity}
                    </td>
                    <td className="px-4 py-3 font-semibold text-teal-800">
                      {row.availableQuantity}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      Min {row.minimumStock} / Reorder {row.reorderLevel}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          row.stockStatus === 'OUT_OF_STOCK'
                            ? 'bg-rose-50 text-rose-700'
                            : row.stockStatus === 'LOW_STOCK'
                              ? 'bg-amber-50 text-amber-700'
                              : row.stockStatus === 'EXCESS_STOCK'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {row.stockStatus}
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
