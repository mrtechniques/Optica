'use client';

import { useQuery } from '@tanstack/react-query';
import { Loader2, Printer } from 'lucide-react';
import { useParams } from 'next/navigation';
import { Suspense } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

function PrescriptionDetailInner() {
  const { prescriptionId } = useParams<{ prescriptionId: string }>();

  const { data: rx, isLoading, error } = useQuery({
    queryKey: ['clinic', 'prescription', prescriptionId],
    queryFn: () => clinicApi.getPrescription(prescriptionId),
    enabled: Boolean(prescriptionId),
  });

  return (
    <WorkspaceShell
      title={rx ? `Prescription ${rx.prescriptionNumber}` : 'Prescription Detail'}
      subtitle="OD / OS optical prescription specifications."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Prescriptions', href: '/organization/clinic/prescriptions' },
        { label: rx?.prescriptionNumber ?? 'Detail' },
      ]}
      actions={
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          <Printer className="h-4 w-4" />
          Print
        </button>
      }
    >
      <div className="space-y-6">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error
                ? error.message
                : 'Unable to load prescription'
            }
          />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          rx && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-slate-500">Patient</p>
                  <p className="font-semibold text-slate-900">
                    {rx.patient
                      ? rx.patient.preferredName ??
                        `${rx.patient.firstName} ${rx.patient.lastName ?? ''}`.trim()
                      : 'Patient'}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Status</p>
                  <p className="font-semibold text-slate-900">{rx.status}</p>
                </div>
              </div>

              <table className="w-full text-center text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Eye</th>
                    <th className="px-3 py-2">SPH</th>
                    <th className="px-3 py-2">CYL</th>
                    <th className="px-3 py-2">AXIS</th>
                    <th className="px-3 py-2">ADD</th>
                    <th className="px-3 py-2">Dist PD</th>
                    <th className="px-3 py-2">Near PD</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rx.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 font-bold">{item.eye}</td>
                      <td className="px-3 py-2.5">{item.sphere ?? '—'}</td>
                      <td className="px-3 py-2.5">{item.cylinder ?? '—'}</td>
                      <td className="px-3 py-2.5">{item.axis ?? '—'}</td>
                      <td className="px-3 py-2.5">{item.add ?? '—'}</td>
                      <td className="px-3 py-2.5">{item.distancePd ?? '—'}</td>
                      <td className="px-3 py-2.5">{item.nearPd ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function PrescriptionDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <PrescriptionDetailInner />
    </Suspense>
  );
}
