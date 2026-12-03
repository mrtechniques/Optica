'use client';

import { INVENTORY_UNITS } from '@optica/validators';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';
import {
  procurementApi,
  type PurchaseOrderRow,
  suppliersApi,
} from '@/lib/procurement-api';

interface PoLineDraft {
  productId: string;
  productVariantId: string;
  supplierProductMappingId: string;
  orderedQuantity: string;
  unit: string;
  unitConversionFactor: string;
  unitPrice: string;
  discountPercentage: string;
  taxRate: string;
  notes: string;
}

interface PurchaseOrderFormProps {
  mode: 'create' | 'edit';
  initialOrder?: PurchaseOrderRow;
  cancelHref: string;
  onSuccess: (poId: string) => void;
}

export function PurchaseOrderForm({
  mode,
  initialOrder,
  cancelHref,
  onSuccess,
}: PurchaseOrderFormProps) {
  const [supplierId, setSupplierId] = useState(
    initialOrder?.supplierId ?? '',
  );
  const [branchId, setBranchId] = useState(initialOrder?.branchId ?? '');
  const [expectedDeliveryDate, setExpectedDeliveryDate] = useState(
    initialOrder?.expectedDeliveryDate
      ? initialOrder.expectedDeliveryDate.slice(0, 10)
      : '',
  );
  const [shippingCharges, setShippingCharges] = useState(
    initialOrder?.shippingCharges ?? '0.00',
  );
  const [otherCharges, setOtherCharges] = useState(
    initialOrder?.otherCharges ?? '0.00',
  );
  const [paymentTerms, setPaymentTerms] = useState(
    initialOrder?.paymentTerms ?? '',
  );
  const [notes, setNotes] = useState(initialOrder?.notes ?? '');
  const [internalNotes, setInternalNotes] = useState(
    initialOrder?.internalNotes ?? '',
  );
  const [lines, setLines] = useState<PoLineDraft[]>(() =>
    initialOrder?.items && initialOrder.items.length > 0
      ? initialOrder.items.map((i) => ({
          productId: i.productId,
          productVariantId: i.productVariantId,
          supplierProductMappingId: i.supplierProductMappingId ?? '',
          orderedQuantity: i.orderedQuantity,
          unit: i.unit,
          unitConversionFactor: i.unitConversionFactor,
          unitPrice: i.unitPrice,
          discountPercentage: i.discountPercentage,
          taxRate: i.taxRate,
          notes: i.notes ?? '',
        }))
      : [
          {
            productId: '',
            productVariantId: '',
            supplierProductMappingId: '',
            orderedQuantity: '1',
            unit: 'PIECE',
            unitConversionFactor: '1',
            unitPrice: '0.00',
            discountPercentage: '0',
            taxRate: '0',
            notes: '',
          },
        ],
  );
  const [productSearch, setProductSearch] = useState('');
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
    queryKey: ['suppliers', 'active-for-po'],
    queryFn: () => suppliersApi.list({ status: 'ACTIVE', limit: 100 }),
  });
  const { data: supplierDetail } = useQuery({
    queryKey: ['suppliers', 'detail-for-po', supplierId],
    queryFn: () => suppliersApi.get(supplierId),
    enabled: Boolean(supplierId),
  });
  const { data: productsPage } = useQuery({
    queryKey: ['catalog', 'products-for-po', productSearch],
    queryFn: () =>
      catalogApi.listProducts({
        q: productSearch.trim() || undefined,
        limit: 100,
      }),
  });

  const activeBranches = (orgBranches?.branches ?? []).filter((b) => b.isActive);
  const selectedBranch = branchId || context?.activeBranchId || '';
  const mappings = supplierDetail?.productMappings ?? [];

  const variantChoices = (productsPage?.items ?? []).flatMap((p) =>
    p.variants.map((v) => {
      const mapping = mappings.find(
        (m) =>
          m.productVariantId === v.id ||
          (!m.productVariantId && m.productId === p.id),
      );
      return {
        productId: p.id,
        variantId: v.id,
        sku: v.sku,
        name: `${p.name} — ${v.variantName} (${v.sku})`,
        inventoryUnit: p.inventoryUnit,
        purchaseCost: v.purchaseCost,
        gstRate: p.gstRate ?? '0',
        mapping,
      };
    }),
  );

  const previewTotals = lines.reduce(
    (acc, line) => {
      const qty = Number(line.orderedQuantity || 0);
      const price = Number(line.unitPrice || 0);
      const discPct = Number(line.discountPercentage || 0);
      const taxPct = Number(line.taxRate || 0);
      const gross = qty * price;
      const disc = gross * (discPct / 100);
      const taxable = gross - disc;
      const tax = taxable * (taxPct / 100);
      return {
        subtotal: acc.subtotal + gross,
        discount: acc.discount + disc,
        tax: acc.tax + tax,
        total: acc.total + taxable + tax,
      };
    },
    { subtotal: 0, discount: 0, tax: 0, total: 0 },
  );
  const grandTotalPreview =
    previewTotals.total +
    Number(shippingCharges || 0) +
    Number(otherCharges || 0);

  async function handleSave(submitAfter: boolean) {
    setError('');
    setBusy(true);
    try {
      const itemsPayload = lines.map((l) => ({
        productId: l.productId,
        productVariantId: l.productVariantId,
        ...(l.supplierProductMappingId
          ? { supplierProductMappingId: l.supplierProductMappingId }
          : {}),
        orderedQuantity: l.orderedQuantity.trim(),
        unit: l.unit,
        unitConversionFactor: l.unitConversionFactor.trim() || '1',
        unitPrice: l.unitPrice.trim(),
        discountPercentage: l.discountPercentage.trim() || '0',
        taxRate: l.taxRate.trim() || '0',
        ...(l.notes.trim() ? { notes: l.notes.trim() } : {}),
      }));

      const saved =
        mode === 'create'
          ? await procurementApi.createPurchaseOrder({
              branchId: selectedBranch || undefined,
              supplierId,
              expectedDeliveryDate: expectedDeliveryDate || undefined,
              shippingCharges: shippingCharges.trim() || '0.00',
              otherCharges: otherCharges.trim() || '0.00',
              paymentTerms: paymentTerms.trim() || undefined,
              notes: notes.trim() || undefined,
              internalNotes: internalNotes.trim() || undefined,
              items: itemsPayload,
            })
          : await procurementApi.updatePurchaseOrder(initialOrder!.id, {
              expectedDeliveryDate: expectedDeliveryDate || null,
              shippingCharges: shippingCharges.trim() || '0.00',
              otherCharges: otherCharges.trim() || '0.00',
              paymentTerms: paymentTerms.trim() || null,
              notes: notes.trim() || null,
              internalNotes: internalNotes.trim() || null,
              items: itemsPayload,
            });

      if (submitAfter) {
        await procurementApi.submitPurchaseOrder(saved.id);
      }
      onSuccess(saved.id);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Failed to save purchase order',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave(false);
      }}
      className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      {error ? <FormAlert variant="error" message={error} /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Supplier *
          </label>
          <select
            value={supplierId}
            onChange={(e) => setSupplierId(e.target.value)}
            disabled={mode === 'edit'}
            required
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
          >
            <option value="">Select active supplier</option>
            {(suppliersPage?.items ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.supplierName} ({s.supplierCode})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Receiving Branch *
          </label>
          <select
            value={selectedBranch}
            onChange={(e) => setBranchId(e.target.value)}
            disabled={mode === 'edit'}
            required
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-50"
          >
            <option value="">Select receiving branch</option>
            {activeBranches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.code})
              </option>
            ))}
          </select>
        </div>

        <TextInput
          label="Expected Delivery Date"
          type="date"
          value={expectedDeliveryDate}
          onChange={(e) => setExpectedDeliveryDate(e.target.value)}
        />
      </div>

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Purchase Order Items
            </h2>
            <p className="text-xs text-slate-500">
              Supplier product mappings pre-fill vendor SKU codes, units, and
              pricing when available.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={productSearch}
              onChange={(e) => setProductSearch(e.target.value)}
              placeholder="Filter products..."
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
            />
            <button
              type="button"
              onClick={() =>
                setLines((prev) => [
                  ...prev,
                  {
                    productId: '',
                    productVariantId: '',
                    supplierProductMappingId: '',
                    orderedQuantity: '1',
                    unit: 'PIECE',
                    unitConversionFactor: '1',
                    unitPrice: '0.00',
                    discountPercentage: '0',
                    taxRate: '0',
                    notes: '',
                  },
                ])
              }
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {lines.map((line, index) => {
            const matchedChoice = variantChoices.find(
              (c) => c.variantId === line.productVariantId,
            );
            return (
              <div
                key={index}
                className="grid items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-12"
              >
                <div className="sm:col-span-4">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Product Variant *
                  </label>
                  <select
                    value={line.productVariantId}
                    onChange={(e) => {
                      const vId = e.target.value;
                      const choice = variantChoices.find(
                        (c) => c.variantId === vId,
                      );
                      setLines((prev) =>
                        prev.map((row, idx) =>
                          idx === index && choice
                            ? {
                                ...row,
                                productId: choice.productId,
                                productVariantId: choice.variantId,
                                supplierProductMappingId:
                                  choice.mapping?.id ?? '',
                                unit:
                                  choice.mapping?.purchaseUnit ??
                                  choice.inventoryUnit,
                                unitConversionFactor:
                                  choice.mapping?.unitConversionFactor ?? '1',
                                unitPrice:
                                  choice.mapping?.standardPurchasePrice ??
                                  choice.purchaseCost,
                                taxRate: choice.gstRate,
                              }
                            : row,
                        ),
                      );
                    }}
                    required
                    className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
                  >
                    <option value="">Select variant / SKU</option>
                    {variantChoices.map((c) => (
                      <option key={c.variantId} value={c.variantId}>
                        {c.name}
                        {c.mapping
                          ? ` [Vendor: ${c.mapping.supplierProductCode}]`
                          : ''}
                      </option>
                    ))}
                  </select>
                  {matchedChoice?.mapping ? (
                    <div className="mt-1 font-mono text-[11px] text-teal-800">
                      Supplier Code: {matchedChoice.mapping.supplierProductCode}
                    </div>
                  ) : null}
                </div>

                <div className="sm:col-span-1">
                  <TextInput
                    label="Qty *"
                    value={line.orderedQuantity}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) =>
                          i === index
                            ? { ...r, orderedQuantity: e.target.value }
                            : r,
                        ),
                      )
                    }
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-700">
                    Unit / Conv
                  </label>
                  <div className="flex gap-1">
                    <select
                      value={line.unit}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === index ? { ...r, unit: e.target.value } : r,
                          ),
                        )
                      }
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
                    >
                      {INVENTORY_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={line.unitConversionFactor}
                      onChange={(e) =>
                        setLines((prev) =>
                          prev.map((r, i) =>
                            i === index
                              ? { ...r, unitConversionFactor: e.target.value }
                              : r,
                          ),
                        )
                      }
                      title="Conversion factor to inventory unit"
                      className="w-14 rounded-xl border border-slate-200 px-2 py-2 text-xs"
                    />
                  </div>
                </div>

                <div className="sm:col-span-2">
                  <TextInput
                    label="Unit Price *"
                    value={line.unitPrice}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) =>
                          i === index ? { ...r, unitPrice: e.target.value } : r,
                        ),
                      )
                    }
                    required
                  />
                </div>

                <div className="sm:col-span-1">
                  <TextInput
                    label="Disc %"
                    value={line.discountPercentage}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) =>
                          i === index
                            ? { ...r, discountPercentage: e.target.value }
                            : r,
                        ),
                      )
                    }
                  />
                </div>

                <div className="sm:col-span-1">
                  <TextInput
                    label="Tax %"
                    value={line.taxRate}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((r, i) =>
                          i === index ? { ...r, taxRate: e.target.value } : r,
                        ),
                      )
                    }
                  />
                </div>

                <div className="flex justify-end sm:col-span-1">
                  {lines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setLines((prev) => prev.filter((_, i) => i !== index))
                      }
                      className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput
          label="Shipping Charges"
          value={shippingCharges}
          onChange={(e) => setShippingCharges(e.target.value)}
        />
        <TextInput
          label="Other Charges"
          value={otherCharges}
          onChange={(e) => setOtherCharges(e.target.value)}
        />
        <TextInput
          label="Payment Terms"
          value={paymentTerms}
          onChange={(e) => setPaymentTerms(e.target.value)}
          placeholder="Net 30 days"
        />
        <TextInput
          label="Supplier Notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
        <TextInput
          label="Internal Notes"
          value={internalNotes}
          onChange={(e) => setInternalNotes(e.target.value)}
        />
        <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 text-xs">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal / Disc</span>
            <span>
              ₹{previewTotals.subtotal.toFixed(2)} / -₹
              {previewTotals.discount.toFixed(2)}
            </span>
          </div>
          <div className="mt-1 flex justify-between text-slate-600">
            <span>Tax</span>
            <span>₹{previewTotals.tax.toFixed(2)}</span>
          </div>
          <div className="mt-1 flex justify-between text-sm font-bold text-teal-900">
            <span>Estimated Total</span>
            <span>₹{grandTotalPreview.toFixed(2)}</span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap justify-end gap-3 border-t border-slate-100 pt-4">
        <Link
          href={cancelHref}
          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl border border-teal-700 bg-white px-4 py-2 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save Draft
        </button>
        {mode === 'create' ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSave(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
          >
            Save &amp; Submit for Approval
          </button>
        ) : null}
      </div>
    </form>
  );
}
