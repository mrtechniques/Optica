'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function ExternalPrescriptionsPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'external-prescriptions'],
    queryFn: () => clinicApi.listExternalPrescriptions({ limit: 50 }),
  });

  const verifyMutation = useMutation({
    mutationFn: (id: string) => clinicApi.verifyExternalPrescription(id),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({
        queryKey: ['clinic', 'external-prescriptions'],
      });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Verify failed'),
  });

  return (
    <WorkspaceShell
      title="External Prescriptions"
      subtitle="Verify prescriptions issued by external doctors or clinics before dispensing."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Prescriptions', href: '/organization/clinic/prescriptions' },
        { label: 'External' },
      ]}
      actions={
        <Link
          href="/organization/clinic/prescriptions/external/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          Register External Rx
        </Link>
      }
    >
      <div className="space-y-4">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error
                ? error.message
                : 'Failed to load external prescriptions')
            }
          />
        )}

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
            </div>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">External Prescriber</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Verification</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((ext) => (
                  <tr key={ext.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      {ext.patient
                        ? ext.patient.preferredName ?? ext.patient.firstName
                        : '—'}
                    </td>
                    <td className="px-4 py-3">
                      {ext.externalPrescriberName}
                      {ext.clinicOrHospitalName
                        ? ` (${ext.clinicOrHospitalName})`
                        : ''}
                    </td>
                    <td className="px-4 py-3">
                      {ext.prescriptionDate.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3">{ext.verificationStatus}</td>
                    <td className="px-4 py-3 text-right">
                      {ext.verificationStatus === 'UNVERIFIED' && (
                        <button
                          type="button"
                          onClick={() => verifyMutation.mutate(ext.id)}
                          className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                        >
                          Verify
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No external prescriptions recorded.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </WorkspaceShell>
  );
}
