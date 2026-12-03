'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Boxes,
  Edit3,
  Loader2,
  Plus,
  Power,
  Tag,
} from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';

function ProductDetailContent() {
  const params = useParams<{ productId: string }>();
  const productId = params.productId;
  const queryClient = useQueryClient();

  const [statusError, setStatusError] = useState('');
  const [statusBusy, setStatusBusy] = useState(false);

  const [showAddVariant, setShowAddVariant] = useState(false);
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [variantName, setVariantName] = useState('');
  const [purchaseCost, setPurchaseCost] = useState('0.00');
  const [sellingPrice, setSellingPrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [color, setColor] = useState('');
  const [size, setSize] = useState('');
  const [variantError, setVariantError] = useState('');
  const [variantBusy, setVariantBusy] = useState(false);

  const [priceVariantId, setPriceVariantId] = useState('');
  const [priceBranchId, setPriceBranchId] = useState('');
  const [overrideSellingPrice, setOverrideSellingPrice] = useState('');
  const [overrideMrp, setOverrideMrp] = useState('');
  const [priceMessage, setPriceMessage] = useState('');
  const [priceError, setPriceError] = useState('');
  const [priceBusy, setPriceBusy] = useState(false);

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });

  const { data: product, isLoading, error } = useQuery({
    queryKey: ['catalog', 'product', productId],
    queryFn: () => catalogApi.getProduct(productId),
    enabled: Boolean(productId),
  });

  const { data: orgBranches } = useQuery({
    queryKey: ['organization', 'branches'],
    queryFn: () => orgApi.getOrganizationBranches(),
  });

  const permissions = new Set(context?.permissions ?? []);
  const canUpdate = context?.isOwner || permissions.has('products.update');
  const canDeactivate =
    context?.isOwner || permissions.has('products.deactivate');
  const canManagePrices =
    context?.isOwner || permissions.has('products.manage_prices');

  async function toggleStatus() {
    if (!product) return;
    setStatusError('');
    setStatusBusy(true);
    try {
      await catalogApi.updateProductStatus(product.id, !product.isActive);
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'product', product.id],
      });
    } catch (err) {
      setStatusError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to update product status',
      );
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleAddVariant(e: React.FormEvent) {
    e.preventDefault();
    if (!product) return;
    setVariantError('');
    setVariantBusy(true);
    try {
      await catalogApi.addVariant(product.id, {
        sku: sku.trim() || undefined,
        barcode: barcode.trim() || undefined,
        variantName: variantName.trim(),
        purchaseCost: purchaseCost.trim() || '0.00',
        sellingPrice: sellingPrice.trim(),
        mrp: mrp.trim() || undefined,
        attributes: {
          ...(color.trim() ? { color: color.trim() } : {}),
          ...(size.trim() ? { size: size.trim() } : {}),
        },
      });
      setSku('');
      setBarcode('');
      setVariantName('');
      setPurchaseCost('0.00');
      setSellingPrice('');
      setMrp('');
      setColor('');
      setSize('');
      setShowAddVariant(false);
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'product', product.id],
      });
    } catch (err) {
      setVariantError(
        err instanceof ApiClientError ? err.message : 'Failed to create variant',
      );
    } finally {
      setVariantBusy(false);
    }
  }

  async function handleSetBranchPrice(e: React.FormEvent) {
    e.preventDefault();
    if (!product || !priceVariantId) return;
    setPriceError('');
    setPriceMessage('');
    setPriceBusy(true);
    try {
      await catalogApi.setBranchPrice(priceVariantId, {
        branchId: priceBranchId || context?.activeBranchId || undefined,
        sellingPrice: overrideSellingPrice.trim(),
        mrp: overrideMrp.trim() || undefined,
        isActive: true,
      });
      setPriceMessage('Branch price override saved successfully.');
      setPriceVariantId('');
      setOverrideSellingPrice('');
      setOverrideMrp('');
      await queryClient.invalidateQueries({
        queryKey: ['catalog', 'product', product.id],
      });
    } catch (err) {
      setPriceError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save branch price override',
      );
    } finally {
      setPriceBusy(false);
    }
  }

  const branchList = orgBranches?.branches ?? [];

  return (
    <WorkspaceShell
      title={product ? product.name : 'Product Details'}
      subtitle={
        product
          ? `${product.productCode} • ${product.productType}${product.brand ? ` • ${product.brand.name}` : ''}`
          : 'Loading optical product specifications and branch stock...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Products', href: '/organization/products' },
        { label: product?.productCode ?? 'Detail' },
      ]}
      actions={
        product ? (
          <div className="flex flex-wrap gap-2">
            {canUpdate ? (
              <Link
                href={`/organization/products/${product.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit Product
              </Link>
            ) : null}
            {canDeactivate ? (
              <button
                type="button"
                onClick={toggleStatus}
                disabled={statusBusy}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-white disabled:opacity-60 ${
                  product.isActive
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {product.isActive ? 'Deactivate' : 'Activate'}
              </button>
            ) : null}
          </div>
        ) : null
      }
    >
      {statusError ? <FormAlert variant="error" message={statusError} /> : null}
      {priceMessage ? <FormAlert variant="success" message={priceMessage} /> : null}
      {error instanceof Error ? (
        <FormAlert variant="error" message={error.message} />
      ) : null}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading product details...
        </div>
      ) : product ? (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
              <h2 className="text-sm font-semibold text-slate-900">
                Classification &amp; Optical Specifications
              </h2>
              <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Product Code</dt>
                  <dd className="font-mono font-medium text-slate-900">
                    {product.productCode}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Product Type</dt>
                  <dd className="font-medium text-slate-900">
                    {product.productType}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Category</dt>
                  <dd className="text-slate-800">
                    {product.category?.name ?? '—'}
                    {product.subcategory ? ` / ${product.subcategory.name}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">
                    Brand &amp; Manufacturer
                  </dt>
                  <dd className="text-slate-800">
                    {product.brand?.name ?? 'Unbranded'}
                    {product.manufacturer
                      ? ` (${product.manufacturer.name})`
                      : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Model</dt>
                  <dd className="text-slate-800">
                    {product.modelName || product.modelNumber
                      ? `${product.modelName ?? ''} ${product.modelNumber ?? ''}`.trim()
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Inventory &amp; Tracking</dt>
                  <dd className="text-slate-800">
                    {product.inventoryUnit}
                    {product.requiresBatchTracking ? ' • Batch tracked' : ''}
                    {product.requiresExpiryTracking ? ' • Expiry tracked' : ''}
                  </dd>
                </div>
              </dl>

              {product.specifications &&
              Object.keys(product.specifications).length > 0 ? (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Optical Specifications
                  </h3>
                  <div className="mt-2 grid gap-2 sm:grid-cols-3">
                    {Object.entries(product.specifications).map(([k, v]) => (
                      <div
                        key={k}
                        className="rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <div className="text-slate-500">{k}</div>
                        <div className="font-medium text-slate-900">
                          {Array.isArray(v) ? v.join(', ') : String(v)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">
                Tax, Warranty &amp; Compliance
              </h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Tax Category</dt>
                  <dd className="font-medium text-slate-900">
                    {product.taxCategory} (
                    {product.isPriceTaxInclusive
                      ? 'Tax inclusive'
                      : 'Tax exclusive'}
                    )
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">HSN Code</dt>
                  <dd className="font-mono text-slate-800">
                    {product.hsnCode ?? 'Not configured'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">GST Rate</dt>
                  <dd className="text-slate-800">
                    {product.gstRate ? `${product.gstRate}%` : 'Not configured'}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Warranty</dt>
                  <dd className="text-slate-800">
                    {product.warrantyMonths !== null
                      ? `${product.warrantyMonths} months`
                      : 'None'}
                    {product.warrantyTerms ? ` — ${product.warrantyTerms}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Status</dt>
                  <dd>
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        product.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {product.isActive ? 'Active' : 'Inactive'}
                    </span>
                  </dd>
                </div>
              </dl>
            </section>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  SKU Variants ({product.variants.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Manage variant SKUs, barcodes, branch price overrides, and view
                  branch stock levels.
                </p>
              </div>
              {canUpdate ? (
                <button
                  type="button"
                  onClick={() => setShowAddVariant((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3 py-2 text-xs font-medium text-white hover:bg-teal-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Variant
                </button>
              ) : null}
            </div>

            {showAddVariant ? (
              <form
                onSubmit={handleAddVariant}
                className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                {variantError ? (
                  <FormAlert variant="error" message={variantError} />
                ) : null}
                <div className="grid gap-3 sm:grid-cols-4">
                  <TextInput
                    label="Variant Name *"
                    value={variantName}
                    onChange={(e) => setVariantName(e.target.value)}
                    placeholder="Gold / 52-18-140"
                    required
                  />
                  <TextInput
                    label="SKU (auto if blank)"
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="RB-3025-GLD-52"
                  />
                  <TextInput
                    label="Barcode"
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                  />
                  <TextInput
                    label="Purchase Cost *"
                    value={purchaseCost}
                    onChange={(e) => setPurchaseCost(e.target.value)}
                    required
                  />
                  <TextInput
                    label="Selling Price *"
                    value={sellingPrice}
                    onChange={(e) => setSellingPrice(e.target.value)}
                    placeholder="6990.00"
                    required
                  />
                  <TextInput
                    label="MRP"
                    value={mrp}
                    onChange={(e) => setMrp(e.target.value)}
                    placeholder="7490.00"
                  />
                  <TextInput
                    label="Color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                  />
                  <TextInput
                    label="Size"
                    value={size}
                    onChange={(e) => setSize(e.target.value)}
                  />
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddVariant(false)}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={variantBusy}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {variantBusy ? 'Saving...' : 'Create Variant'}
                  </button>
                </div>
              </form>
            ) : null}

            <div className="mt-4 overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">SKU / Barcode</th>
                    <th className="px-3 py-2.5">Variant</th>
                    <th className="px-3 py-2.5">Cost / Selling / MRP</th>
                    <th className="px-3 py-2.5">Branch Stock</th>
                    <th className="px-3 py-2.5">Branch Overrides</th>
                    {canManagePrices ? (
                      <th className="px-3 py-2.5 text-right">Pricing</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {product.variants.map((v) => (
                    <tr key={v.id}>
                      <td className="px-3 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {v.sku}
                        </div>
                        {v.barcode ? (
                          <div className="font-mono text-[11px] text-slate-500">
                            {v.barcode}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">
                          {v.variantName}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        <div>Cost: ₹{v.purchaseCost}</div>
                        <div className="font-semibold text-slate-900">
                          Base Selling: ₹{v.sellingPrice}
                        </div>
                        {v.mrp ? <div>MRP: ₹{v.mrp}</div> : null}
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {v.inventories && v.inventories.length > 0 ? (
                          <div className="space-y-1">
                            {v.inventories.map((inv) => (
                              <div
                                key={inv.id}
                                className="flex items-center gap-1.5 text-slate-700"
                              >
                                <Boxes className="h-3.5 w-3.5 text-teal-700" />
                                <span className="font-medium">
                                  {inv.branch?.code ?? inv.branchId}:
                                </span>
                                <span>
                                  {inv.availableQuantity} avail ({inv.quantityOnHand}{' '}
                                  on hand)
                                </span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">No stock yet</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-xs">
                        {v.branchPrices && v.branchPrices.length > 0 ? (
                          <div className="space-y-1">
                            {v.branchPrices.map((bp) => (
                              <div key={bp.id} className="text-slate-700">
                                <span className="font-medium">
                                  {bp.branch?.code ?? bp.branchId}:
                                </span>{' '}
                                ₹{bp.sellingPrice}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-slate-400">Base price</span>
                        )}
                      </td>
                      {canManagePrices ? (
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setPriceVariantId(v.id);
                              setPriceBranchId(context?.activeBranchId ?? '');
                              setOverrideSellingPrice(v.sellingPrice);
                              setOverrideMrp(v.mrp ?? '');
                              setPriceError('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                          >
                            <Tag className="h-3 w-3" />
                            Branch Price
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {priceVariantId ? (
              <form
                onSubmit={handleSetBranchPrice}
                className="mt-4 rounded-xl border border-teal-200 bg-teal-50/40 p-4"
              >
                <h3 className="text-xs font-semibold uppercase tracking-wide text-teal-900">
                  Set Branch Price Override
                </h3>
                {priceError ? (
                  <div className="mt-2">
                    <FormAlert variant="error" message={priceError} />
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Branch
                    </label>
                    <select
                      value={priceBranchId}
                      onChange={(e) => setPriceBranchId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                    >
                      {branchList.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name} ({b.code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <TextInput
                    label="Override Selling Price *"
                    value={overrideSellingPrice}
                    onChange={(e) => setOverrideSellingPrice(e.target.value)}
                    required
                  />
                  <TextInput
                    label="Override MRP"
                    value={overrideMrp}
                    onChange={(e) => setOverrideMrp(e.target.value)}
                  />
                </div>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPriceVariantId('')}
                    className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={priceBusy}
                    className="rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                  >
                    {priceBusy ? 'Saving...' : 'Save Override'}
                  </button>
                </div>
              </form>
            ) : null}
          </section>
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function ProductDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading product...
        </div>
      }
    >
      <ProductDetailContent />
    </Suspense>
  );
}
