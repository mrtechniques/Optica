'use client';

import { SUPPLIER_TYPES } from '@optica/validators';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FormAlert, TextInput } from '@/components/ui/form-fields';
import { ApiClientError } from '@/lib/api-client';
import { type SupplierItem, suppliersApi } from '@/lib/procurement-api';

interface SupplierFormProps {
  mode: 'create' | 'edit';
  initialSupplier?: SupplierItem;
  cancelHref: string;
  onSuccess: (supplierId: string) => void;
}

export function SupplierForm({
  mode,
  initialSupplier,
  cancelHref,
  onSuccess,
}: SupplierFormProps) {
  const [supplierName, setSupplierName] = useState(
    initialSupplier?.supplierName ?? '',
  );
  const [legalName, setLegalName] = useState(initialSupplier?.legalName ?? '');
  const [supplierType, setSupplierType] = useState(
    initialSupplier?.supplierType ?? 'DISTRIBUTOR',
  );
  const [primaryContactName, setPrimaryContactName] = useState(
    initialSupplier?.primaryContactName ?? '',
  );
  const [email, setEmail] = useState(initialSupplier?.email ?? '');
  const [phone, setPhone] = useState(initialSupplier?.phone ?? '');
  const [gstin, setGstin] = useState(initialSupplier?.gstin ?? '');
  const [pan, setPan] = useState(initialSupplier?.pan ?? '');
  const [city, setCity] = useState(initialSupplier?.city ?? '');
  const [state, setState] = useState(initialSupplier?.state ?? '');
  const [stateCode, setStateCode] = useState(initialSupplier?.stateCode ?? '');
  const [pincode, setPincode] = useState(initialSupplier?.pincode ?? '');
  const [billingAddress, setBillingAddress] = useState(
    initialSupplier?.billingAddress ?? '',
  );
  const [shippingAddress, setShippingAddress] = useState(
    initialSupplier?.shippingAddress ?? '',
  );
  const [paymentTermsDays, setPaymentTermsDays] = useState(
    String(initialSupplier?.paymentTermsDays ?? 30),
  );
  const [creditLimit, setCreditLimit] = useState(
    initialSupplier?.creditLimit ?? '',
  );
  const [notes, setNotes] = useState(initialSupplier?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        supplierName: supplierName.trim(),
        legalName: legalName.trim() || undefined,
        supplierType,
        primaryContactName: primaryContactName.trim() || undefined,
        email: email.trim() || undefined,
        phone: phone.trim() || undefined,
        gstin: gstin.trim().toUpperCase() || undefined,
        pan: pan.trim().toUpperCase() || undefined,
        city: city.trim() || undefined,
        state: state.trim() || undefined,
        stateCode: stateCode.trim() || undefined,
        pincode: pincode.trim() || undefined,
        billingAddress: billingAddress.trim() || undefined,
        shippingAddress: shippingAddress.trim() || undefined,
        paymentTermsDays: Number(paymentTermsDays || 30),
        creditLimit: creditLimit.trim() || undefined,
        notes: notes.trim() || undefined,
      };
      const saved =
        mode === 'create'
          ? await suppliersApi.create(payload)
          : await suppliersApi.update(initialSupplier!.id, payload);
      onSuccess(saved.id);
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.message : 'Failed to save supplier',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      {error ? <FormAlert variant="error" message={error} /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput
          label="Supplier Name *"
          value={supplierName}
          onChange={(e) => setSupplierName(e.target.value)}
          placeholder="EssilorLuxottica India"
          required
        />
        <TextInput
          label="Legal Name"
          value={legalName}
          onChange={(e) => setLegalName(e.target.value)}
          placeholder="EssilorLuxottica India Pvt Ltd"
        />
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-700">
            Supplier Type
          </label>
          <select
            value={supplierType}
            onChange={(e) => setSupplierType(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
          >
            {SUPPLIER_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <TextInput
          label="Primary Contact"
          value={primaryContactName}
          onChange={(e) => setPrimaryContactName(e.target.value)}
        />
        <TextInput
          label="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextInput
          label="Phone"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <TextInput
          label="GSTIN (optional for unregistered)"
          value={gstin}
          onChange={(e) => setGstin(e.target.value)}
          placeholder="29ABCDE1234F1Z5"
        />
        <TextInput
          label="PAN"
          value={pan}
          onChange={(e) => setPan(e.target.value)}
          placeholder="ABCDE1234F"
        />
        <TextInput
          label="State Code (2-digit)"
          value={stateCode}
          onChange={(e) => setStateCode(e.target.value)}
          placeholder="29"
        />
        <TextInput
          label="City"
          value={city}
          onChange={(e) => setCity(e.target.value)}
        />
        <TextInput
          label="State"
          value={state}
          onChange={(e) => setState(e.target.value)}
        />
        <TextInput
          label="PIN Code"
          value={pincode}
          onChange={(e) => setPincode(e.target.value)}
        />
        <TextInput
          label="Payment Terms (Days)"
          type="number"
          value={paymentTermsDays}
          onChange={(e) => setPaymentTermsDays(e.target.value)}
        />
        <TextInput
          label="Credit Limit (INR)"
          value={creditLimit}
          onChange={(e) => setCreditLimit(e.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput
          label="Billing Address"
          value={billingAddress}
          onChange={(e) => setBillingAddress(e.target.value)}
        />
        <TextInput
          label="Shipping Address"
          value={shippingAddress}
          onChange={(e) => setShippingAddress(e.target.value)}
        />
      </div>

      <TextInput
        label="Notes"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
        <Link
          href={cancelHref}
          className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Cancel
        </Link>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {mode === 'create' ? 'Register Supplier' : 'Save Changes'}
        </button>
      </div>
    </form>
  );
}
