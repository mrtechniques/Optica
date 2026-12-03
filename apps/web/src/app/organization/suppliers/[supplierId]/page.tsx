'use client';

import { OPTICA_PERMISSIONS } from '@optica/shared';
import {
  INVENTORY_UNITS,
  SUPPLIER_ADDRESS_TYPES,
} from '@optica/validators';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Edit3, Loader2, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { catalogApi } from '@/lib/catalog-inventory-api';
import { orgApi } from '@/lib/org-api';
import { suppliersApi } from '@/lib/procurement-api';

type TabKey =
  | 'overview'
  | 'contacts'
  | 'addresses'
  | 'products'
  | 'pos'
  | 'grns'
  | 'invoices'
  | 'history';

function SupplierDetailContent() {
  const params = useParams<{ supplierId: string }>();
  const supplierId = params.supplierId;
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<TabKey>('overview');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [busy, setBusy] = useState(false);

  const [cName, setCName] = useState('');
  const [cDesignation, setCDesignation] = useState('');
  const [cEmail, setCEmail] = useState('');
  const [cPhone, setCPhone] = useState('');
  const [cPrimary, setCPrimary] = useState(false);

  const [aType, setAType] = useState('BILLING');
  const [aLine1, setALine1] = useState('');
  const [aCity, setACity] = useState('');
  const [aState, setAState] = useState('');
  const [aStateCode, setAStateCode] = useState('');
  const [aPin, setAPin] = useState('');
  const [aDefault, setADefault] = useState(false);

  const [mProductId, setMProductId] = useState('');
  const [mVariantId, setMVariantId] = useState('');
  const [mCode, setMCode] = useState('');
  const [mUnit, setMUnit] = useState('PIECE');
  const [mFactor, setMFactor] = useState('1');
  const [mPrice, setMPrice] = useState('');

  const { data: context } = useQuery({
    queryKey: ['auth', 'context'],
    queryFn: () => orgApi.getContext(),
  });
  const { data: supplier, isLoading } = useQuery({
    queryKey: ['suppliers', 'detail', supplierId],
    queryFn: () => suppliersApi.get(supplierId),
    enabled: Boolean(supplierId),
  });
  const { data: productsPage } = useQuery({
    queryKey: ['catalog', 'products-for-supplier-map'],
    queryFn: () => catalogApi.listProducts({ limit: 100 }),
  });

  const permissions = new Set(context?.permissions ?? []);
  const isOwner = Boolean(context?.isOwner);
  const canUpdate = isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_UPDATE);
  const canActivate =
    isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_ACTIVATE);
  const canBlock = isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_BLOCK);
  const canContacts =
    isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_CONTACTS);
  const canAddresses =
    isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_ADDRESSES);
  const canProducts =
    isOwner || permissions.has(OPTICA_PERMISSIONS.SUPPLIERS_MANAGE_PRODUCTS);

  const selectedProduct = (productsPage?.items ?? []).find(
    (p) => p.id === mProductId,
  );

  async function refresh() {
    await queryClient.invalidateQueries({
      queryKey: ['suppliers', 'detail', supplierId],
    });
  }

  async function handleStatusChange(nextStatus: 'ACTIVE' | 'INACTIVE' | 'BLOCKED') {
    if (!supplier) return;
    setError('');
    setSuccess('');
    setBusy(true);
    try {
      await suppliersApi.updateStatus(
        supplier.id,
        nextStatus,
        nextStatus === 'BLOCKED' ? 'Blocked by authorized administrator' : undefined,
      );
      setSuccess(`Supplier status changed to ${nextStatus}.`);
      await refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Status update failed',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!supplier) return;
    setError('');
    setBusy(true);
    try {
      await suppliersApi.addContact(supplier.id, {
        name: cName.trim(),
        designation: cDesignation.trim() || undefined,
        email: cEmail.trim() || undefined,
        phone: cPhone.trim() || undefined,
        isPrimary: cPrimary,
      });
      setCName('');
      setCDesignation('');
      setCEmail('');
      setCPhone('');
      setCPrimary(false);
      setSuccess('Contact added.');
      await refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to add contact',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleAddAddress(e: React.FormEvent) {
    e.preventDefault();
    if (!supplier) return;
    setError('');
    setBusy(true);
    try {
      await suppliersApi.addAddress(supplier.id, {
        addressType: aType,
        addressLine1: aLine1.trim(),
        city: aCity.trim(),
        state: aState.trim(),
        stateCode: aStateCode.trim() || undefined,
        pincode: aPin.trim(),
        isDefault: aDefault,
      });
      setALine1('');
      setACity('');
      setAState('');
      setAStateCode('');
      setAPin('');
      setADefault(false);
      setSuccess('Address added.');
      await refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to add address',
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleMapProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!supplier) return;
    setError('');
    setBusy(true);
    try {
      await suppliersApi.mapProduct(supplier.id, {
        productId: mProductId,
        productVariantId: mVariantId || undefined,
        supplierProductCode: mCode.trim(),
        purchaseUnit: mUnit,
        unitConversionFactor: mFactor.trim() || '1',
        standardPurchasePrice: mPrice.trim() || undefined,
      });
      setMCode('');
      setMPrice('');
      setSuccess('Supplier product SKU mapped.');
      await refresh();
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to map SKU',
      );
    } finally {
      setBusy(false);
    }
  }

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'contacts', label: `Contacts (${supplier?.contacts.length ?? 0})` },
    { key: 'addresses', label: `Addresses (${supplier?.addresses.length ?? 0})` },
    { key: 'products', label: `Products (${supplier?.productMappings.length ?? 0})` },
    { key: 'pos', label: `Purchase Orders (${supplier?.purchaseOrders.length ?? 0})` },
    { key: 'grns', label: `GRNs (${supplier?.goodsReceivedNotes.length ?? 0})` },
    { key: 'invoices', label: `Invoices (${supplier?.supplierInvoices.length ?? 0})` },
    { key: 'history', label: 'History' },
  ];

  return (
    <WorkspaceShell
      title={supplier ? supplier.supplierName : 'Supplier Details'}
      subtitle={
        supplier
          ? `${supplier.supplierCode} • ${supplier.supplierType} • GSTIN: ${supplier.gstin ?? 'Unregistered'}`
          : 'Loading supplier details...'
      }
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Suppliers', href: '/organization/suppliers' },
        { label: supplier?.supplierCode ?? 'Detail' },
      ]}
      actions={
        supplier ? (
          <div className="flex flex-wrap gap-2">
            {canUpdate ? (
              <Link
                href={`/organization/suppliers/${supplier.id}/edit`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="h-3.5 w-3.5" />
                Edit
              </Link>
            ) : null}
            {canActivate && supplier.status !== 'ACTIVE' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStatusChange('ACTIVE')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-medium text-white"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Activate
              </button>
            ) : null}
            {canBlock && supplier.status !== 'BLOCKED' ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleStatusChange('BLOCKED')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-700 px-3 py-2 text-xs font-medium text-white"
              >
                <Ban className="h-3.5 w-3.5" />
                Block
              </button>
            ) : null}
          </div>
        ) : null
      }
    >
      {error ? <FormAlert variant="error" message={error} /> : null}
      {success ? <FormAlert variant="success" message={success} /> : null}

      {isLoading ? (
        <div className="flex items-center justify-center rounded-2xl border border-slate-200 bg-white py-14 text-sm text-slate-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-teal-700" />
          Loading supplier...
        </div>
      ) : supplier ? (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`rounded-xl px-3.5 py-2 text-xs font-medium ${
                  tab === t.key
                    ? 'bg-teal-700 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'overview' ? (
            <div className="grid gap-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:grid-cols-3">
              <div>
                <div className="text-xs text-slate-500">Status</div>
                <div className="mt-1 font-semibold text-slate-900">
                  {supplier.status}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Payment Terms</div>
                <div className="mt-1 font-medium text-slate-900">
                  {supplier.paymentTermsDays} days
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">
                  Recorded Invoices Total
                </div>
                <div className="mt-1 font-semibold text-teal-800">
                  ₹{supplier.outstandingSummary?.recordedInvoiceTotal ?? '0.00'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">GSTIN / PAN</div>
                <div className="mt-1 font-mono text-sm text-slate-800">
                  {supplier.gstin ?? 'Unregistered'}
                  {supplier.pan ? ` • ${supplier.pan}` : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">State / Code</div>
                <div className="mt-1 text-sm text-slate-800">
                  {supplier.state ?? '—'}
                  {supplier.stateCode ? ` (${supplier.stateCode})` : ''}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Billing Address</div>
                <div className="mt-1 text-sm text-slate-800">
                  {supplier.billingAddress ?? '—'}
                </div>
              </div>
            </div>
          ) : null}

          {tab === 'contacts' ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              {canContacts ? (
                <form
                  onSubmit={handleAddContact}
                  className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5"
                >
                  <TextInput
                    label="Name *"
                    value={cName}
                    onChange={(e) => setCName(e.target.value)}
                    required
                  />
                  <TextInput
                    label="Designation"
                    value={cDesignation}
                    onChange={(e) => setCDesignation(e.target.value)}
                  />
                  <TextInput
                    label="Email"
                    value={cEmail}
                    onChange={(e) => setCEmail(e.target.value)}
                  />
                  <TextInput
                    label="Phone"
                    value={cPhone}
                    onChange={(e) => setCPhone(e.target.value)}
                  />
                  <div className="flex items-end justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={cPrimary}
                        onChange={(e) => setCPrimary(e.target.checked)}
                      />
                      Primary
                    </label>
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-teal-700 px-3 py-2 text-xs font-medium text-white"
                    >
                      Add
                    </button>
                  </div>
                </form>
              ) : null}

              <div className="divide-y divide-slate-100">
                {supplier.contacts.map((c) => (
                  <div key={c.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <span className="font-medium text-slate-900">{c.name}</span>
                      {c.isPrimary ? (
                        <span className="ml-2 rounded-full bg-teal-50 px-2 py-0.5 text-xs text-teal-800">
                          Primary
                        </span>
                      ) : null}
                      <div className="text-xs text-slate-500">
                        {c.designation ?? ''} • {c.email ?? ''} • {c.phone ?? ''}
                      </div>
                    </div>
                    {canContacts ? (
                      <button
                        type="button"
                        onClick={async () => {
                          await suppliersApi.deleteContact(supplier.id, c.id);
                          await refresh();
                        }}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'addresses' ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              {canAddresses ? (
                <form
                  onSubmit={handleAddAddress}
                  className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-6"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Type
                    </label>
                    <select
                      value={aType}
                      onChange={(e) => setAType(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
                    >
                      {SUPPLIER_ADDRESS_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <TextInput
                    label="Address Line 1 *"
                    value={aLine1}
                    onChange={(e) => setALine1(e.target.value)}
                    required
                  />
                  <TextInput
                    label="City *"
                    value={aCity}
                    onChange={(e) => setACity(e.target.value)}
                    required
                  />
                  <TextInput
                    label="State *"
                    value={aState}
                    onChange={(e) => setAState(e.target.value)}
                    required
                  />
                  <TextInput
                    label="State Code"
                    value={aStateCode}
                    onChange={(e) => setAStateCode(e.target.value)}
                    placeholder="29"
                  />
                  <div className="flex items-end gap-2">
                    <TextInput
                      label="PIN *"
                      value={aPin}
                      onChange={(e) => setAPin(e.target.value)}
                      required
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-teal-700 px-3 py-2 text-xs font-medium text-white"
                    >
                      Add
                    </button>
                  </div>
                </form>
              ) : null}

              <div className="divide-y divide-slate-100">
                {supplier.addresses.map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-2.5 text-sm">
                    <div>
                      <span className="font-medium text-slate-900">
                        {a.addressType}
                      </span>
                      <div className="text-xs text-slate-600">
                        {a.addressLine1}, {a.city}, {a.state} ({a.stateCode ?? ''}) —{' '}
                        {a.pincode}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'products' ? (
            <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              {canProducts ? (
                <form
                  onSubmit={handleMapProduct}
                  className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-6"
                >
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      OPTICA Product *
                    </label>
                    <select
                      value={mProductId}
                      onChange={(e) => {
                        setMProductId(e.target.value);
                        setMVariantId('');
                      }}
                      required
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
                    >
                      <option value="">Select product</option>
                      {(productsPage?.items ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} ({p.productCode})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Variant SKU
                    </label>
                    <select
                      value={mVariantId}
                      onChange={(e) => setMVariantId(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
                    >
                      <option value="">All variants / Base</option>
                      {(selectedProduct?.variants ?? []).map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.sku} — {v.variantName}
                        </option>
                      ))}
                    </select>
                  </div>
                  <TextInput
                    label="Supplier Code *"
                    value={mCode}
                    onChange={(e) => setMCode(e.target.value)}
                    placeholder="LUX-RB3025"
                    required
                  />
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Unit / Conv
                    </label>
                    <div className="flex gap-1">
                      <select
                        value={mUnit}
                        onChange={(e) => setMUnit(e.target.value)}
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
                        value={mFactor}
                        onChange={(e) => setMFactor(e.target.value)}
                        placeholder="1"
                        className="w-16 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex items-end gap-2">
                    <TextInput
                      label="Std Cost"
                      value={mPrice}
                      onChange={(e) => setMPrice(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      className="rounded-xl bg-teal-700 px-3 py-2 text-xs font-medium text-white"
                    >
                      Map
                    </button>
                  </div>
                </form>
              ) : null}

              <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                <thead className="bg-slate-50 font-semibold uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Supplier Code</th>
                    <th className="px-3 py-2">OPTICA Product / SKU</th>
                    <th className="px-3 py-2">Purchase Unit (Conv)</th>
                    <th className="px-3 py-2">Std / Last Price</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplier.productMappings.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                        {m.supplierProductCode}
                      </td>
                      <td className="px-3 py-2">
                        <div className="font-medium text-slate-900">
                          {m.product.name}
                        </div>
                        <div className="font-mono text-slate-500">
                          {m.productVariant?.sku ?? 'Product-level'}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        {m.purchaseUnit} (x{m.unitConversionFactor})
                      </td>
                      <td className="px-3 py-2">
                        Std: ₹{m.standardPurchasePrice ?? '—'} • Last: ₹
                        {m.lastPurchasePrice ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {tab === 'pos' || tab === 'history' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Purchase Orders ({supplier.purchaseOrders.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {supplier.purchaseOrders.map((po) => (
                  <div key={po.id} className="flex items-center justify-between py-2.5">
                    <Link
                      href={`/organization/procurement/purchase-orders/${po.id}`}
                      className="font-mono font-medium text-teal-800 hover:underline"
                    >
                      {po.purchaseOrderNumber}
                    </Link>
                    <span className="text-xs text-slate-600">{po.status}</span>
                    <span className="font-medium">₹{po.grandTotal}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'grns' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Goods Received Notes ({supplier.goodsReceivedNotes.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {supplier.goodsReceivedNotes.map((g) => (
                  <div key={g.id} className="flex items-center justify-between py-2.5">
                    <Link
                      href={`/organization/procurement/grn/${g.id}`}
                      className="font-mono font-medium text-teal-800 hover:underline"
                    >
                      {g.grnNumber}
                    </Link>
                    <span className="text-xs text-slate-600">{g.status}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === 'invoices' ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="text-sm font-semibold text-slate-900">
                Supplier Invoices ({supplier.supplierInvoices.length})
              </h3>
              <div className="mt-3 divide-y divide-slate-100 text-sm">
                {supplier.supplierInvoices.map((inv) => (
                  <div key={inv.id} className="flex items-center justify-between py-2.5">
                    <span className="font-mono font-medium">
                      {inv.supplierInvoiceNumber}
                    </span>
                    <span className="text-xs text-slate-600">{inv.status}</span>
                    <span className="font-medium">₹{inv.grandTotal}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </WorkspaceShell>
  );
}

export default function SupplierDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500">
          Loading supplier...
        </div>
      }
    >
      <SupplierDetailContent />
    </Suspense>
  );
}
