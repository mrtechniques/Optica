'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function NewExternalPrescriptionPage() {
  const router = useRouter();
  const [patientId, setPatientId] = useState('');
  const [prescriber, setPrescriber] = useState('');
  const [clinicName, setClinicName] = useState('');
  const [rxDate, setRxDate] = useState('');
  const [odSph, setOdSph] = useState('-1.00');
  const [osSph, setOsSph] = useState('-1.00');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: patients } = useQuery({
    queryKey: ['clinic', 'patients-select-ext'],
    queryFn: () => clinicApi.listPatients({ limit: 50 }),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      clinicApi.registerExternalPrescription({
        patientId,
        externalPrescriberName: prescriber,
        clinicOrHospitalName: clinicName || null,
        prescriptionDate: rxDate,
        measurements: {
          OD: { sphere: odSph },
          OS: { sphere: osSph },
        },
      }),
    onSuccess: () => {
      router.push('/organization/clinic/prescriptions/external');
    },
    onError: (err) =>
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to register external prescription',
      ),
  });

  return (
    <WorkspaceShell
      title="Register External Prescription"
      subtitle="Record an external doctor or clinic prescription for verification."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Prescriptions', href: '/organization/clinic/prescriptions' },
        { label: 'External', href: '/organization/clinic/prescriptions/external' },
        { label: 'New' },
      ]}
    >
      <div className="max-w-2xl space-y-5">
        {errorMsg && <FormAlert variant="error" message={errorMsg} />}

        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Patient *
            </label>
            <select
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="">Select patient...</option>
              {(patients?.items ?? []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.patientNumber} — {p.preferredName ?? p.firstName}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                External Prescriber Name *
              </label>
              <input
                type="text"
                value={prescriber}
                onChange={(e) => setPrescriber(e.target.value)}
                placeholder="Dr. Sharma"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Clinic / Hospital Name
              </label>
              <input
                type="text"
                value={clinicName}
                onChange={(e) => setClinicName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Prescription Date
              </label>
              <input
                type="date"
                value={rxDate}
                onChange={(e) => setRxDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                OD Sphere
              </label>
              <input
                type="text"
                value={odSph}
                onChange={(e) => setOdSph(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                OS Sphere
              </label>
              <input
                type="text"
                value={osSph}
                onChange={(e) => setOsSph(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!patientId || !prescriber.trim() || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Save External Prescription
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
