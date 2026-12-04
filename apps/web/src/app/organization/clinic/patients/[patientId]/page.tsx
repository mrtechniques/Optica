'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

function PatientDetailInner() {
  const { patientId } = useParams<{ patientId: string }>();
  const [tab, setTab] = useState<'overview' | 'history' | 'prescriptions'>(
    'overview',
  );

  const { data: patient, isLoading, error } = useQuery({
    queryKey: ['clinic', 'patient', patientId],
    queryFn: () => clinicApi.getPatient(patientId),
    enabled: Boolean(patientId),
  });

  const { data: history } = useQuery({
    queryKey: ['clinic', 'patient-history', patientId],
    queryFn: () => clinicApi.getPatientHistory(patientId),
    enabled: Boolean(patientId) && tab === 'history',
  });

  const { data: prescriptions } = useQuery({
    queryKey: ['clinic', 'patient-prescriptions', patientId],
    queryFn: () => clinicApi.getPatientPrescriptions(patientId),
    enabled: Boolean(patientId) && tab === 'prescriptions',
  });

  return (
    <WorkspaceShell
      title={patient ? `Patient ${patient.patientNumber}` : 'Patient Profile'}
      subtitle="Clinical patient identity, representatives, medical history, and prescriptions."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Patients', href: '/organization/clinic/patients' },
        { label: patient?.patientNumber ?? 'Detail' },
      ]}
    >
      <div className="space-y-6">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Unable to load patient'
            }
          />
        )}

        <div className="flex gap-2 border-b border-slate-200">
          {(['overview', 'history', 'prescriptions'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-4 py-2 text-sm font-medium capitalize border-b-2 ${
                tab === t
                  ? 'border-teal-600 text-teal-700'
                  : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          patient && (
            <>
              {tab === 'overview' && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <h2 className="text-base font-semibold text-slate-900">
                    {patient.preferredName ??
                      `${patient.firstName} ${patient.lastName ?? ''}`.trim()}
                  </h2>
                  <p className="text-sm text-slate-600">
                    Patient #: {patient.patientNumber} • Status: {patient.status}
                  </p>
                  {patient.customer && (
                    <p className="text-sm text-slate-600">
                      Linked CRM Customer: {patient.customer.displayName} (
                      {patient.customer.customerNumber})
                    </p>
                  )}
                  {patient.medicalAlertSummary && (
                    <div className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                      Medical Alert: {patient.medicalAlertSummary}
                    </div>
                  )}
                </div>
              )}

              {tab === 'history' && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Medical & Ocular History
                  </h3>
                  {(history ?? []).length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No medical history entries recorded.
                    </p>
                  ) : (
                    (history ?? []).map((h) => (
                      <div
                        key={String(h.id)}
                        className="rounded-lg border border-slate-100 p-3 text-sm"
                      >
                        <p className="font-medium text-slate-900">
                          {String(h.category)}
                        </p>
                        <p className="text-slate-600">{String(h.description)}</p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {tab === 'prescriptions' && (
                <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    In-House Prescriptions
                  </h3>
                  {(prescriptions?.inHouse ?? []).map((rx) => (
                    <div
                      key={rx.id}
                      className="flex items-center justify-between rounded-lg border border-slate-100 p-3 text-sm"
                    >
                      <div>
                        <Link
                          href={`/organization/clinic/prescriptions/${rx.id}`}
                          className="font-medium text-teal-700 hover:underline"
                        >
                          {rx.prescriptionNumber}
                        </Link>
                        <p className="text-xs text-slate-500">
                          Status: {rx.status}
                        </p>
                      </div>
                    </div>
                  ))}
                  {(prescriptions?.inHouse ?? []).length === 0 && (
                    <p className="text-sm text-slate-500">
                      No in-house prescriptions yet.
                    </p>
                  )}
                </div>
              )}
            </>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function PatientDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <PatientDetailInner />
    </Suspense>
  );
}
