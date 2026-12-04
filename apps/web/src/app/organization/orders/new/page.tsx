'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';
import { customersApi } from '@/lib/customers-api';
import { spectacleOrdersApi } from '@/lib/spectacle-orders-api';

export default function NewSpectacleOrderPage() {
  const router = useRouter();
  const [customerId, setCustomerId] = useState('');
  const [wearerCustomerId, setWearerCustomerId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [prescriptionId, setPrescriptionId] = useState('');
  const [orderType, setOrderType] = useState('FULL_SPECTACLE');
  const [orderSource, setOrderSource] = useState('IN_HOUSE_PRESCRIPTION');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: customers } = useQuery({
    queryKey: ['orders', 'customers'],
    queryFn: () => customersApi.listCustomers({ limit: 50 }),
  });

  const { data: patients } = useQuery({
    queryKey: ['orders', 'patients'],
    queryFn: () => clinicApi.listPatients({ limit: 50 }),
  });

  const { data: patientRx } = useQuery({
    queryKey: ['orders', 'patient-rx', patientId],
    queryFn: () => clinicApi.getPatientPrescriptions(patientId),
    enabled: Boolean(patientId),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      spectacleOrdersApi.createOrder({
        customerId: customerId || null,
        payerCustomerId: customerId || null,
        wearerCustomerId: wearerCustomerId || customerId || null,
        patientId: patientId || null,
        prescriptionId: prescriptionId || null,
        orderType,
        orderSource,
        notes: notes || null,
      }),
    onSuccess: (created) => {
      router.push(`/organization/orders/${created.id}`);
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to create spectacle order',
      ),
  });

  return (
    <WorkspaceShell
      title="New Spectacle Order"
      subtitle="Link customer, wearer, patient, and immutable prescription snapshot."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Spectacle Orders', href: '/organization/orders' },
        { label: 'New' },
      ]}
    >
      <div className="max-w-3xl space-y-5">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Account / Payer Customer
              </label>
              <select
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Select customer...</option>
                {(customers?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} ({c.customerNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Wearer Customer
              </label>
              <select
                value={wearerCustomerId}
                onChange={(e) => setWearerCustomerId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">Same as account customer</option>
                {(customers?.items ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.displayName} ({c.customerNumber})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Clinical Patient (Optional)
              </label>
              <select
                value={patientId}
                onChange={(e) => {
                  setPatientId(e.target.value);
                  setPrescriptionId('');
                }}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="">No patient / non-Rx</option>
                {(patients?.items ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.patientNumber} — {p.preferredName ?? p.firstName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                In-House Prescription
              </label>
              <select
                value={prescriptionId}
                onChange={(e) => setPrescriptionId(e.target.value)}
                disabled={!patientId}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
              >
                <option value="">Select prescription...</option>
                {(patientRx?.inHouse ?? []).map((rx) => (
                  <option key={rx.id} value={rx.id}>
                    {rx.prescriptionNumber} ({rx.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Order Type
              </label>
              <select
                value={orderType}
                onChange={(e) => setOrderType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="FULL_SPECTACLE">Full Spectacle</option>
                <option value="FRAME_ONLY">Frame Only</option>
                <option value="LENS_ONLY">Lens Only</option>
                <option value="REPLACEMENT_LENS">Replacement Lens</option>
                <option value="SUNGLASSES">Sunglasses</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Order Source
              </label>
              <select
                value={orderSource}
                onChange={(e) => setOrderSource(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="IN_HOUSE_PRESCRIPTION">
                  In-House Prescription
                </option>
                <option value="EXTERNAL_PRESCRIPTION">
                  External Prescription
                </option>
                <option value="NO_PRESCRIPTION">No Prescription</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional dispensing notes"
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>

          <button
            type="button"
            disabled={createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Create Spectacle Order
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
