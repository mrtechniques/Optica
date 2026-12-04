'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function ClinicQueuePage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'queue'],
    queryFn: () => clinicApi.listQueue(),
  });

  const callMutation = useMutation({
    mutationFn: (id: string) => clinicApi.callQueueEntry(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clinic', 'queue'] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Call failed'),
  });

  const startMutation = useMutation({
    mutationFn: (id: string) => clinicApi.startQueueConsultation(id),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['clinic', 'queue'] });
      router.push(
        `/organization/clinic/workspace?encounterId=${res.encounter.id}`,
      );
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Start failed'),
  });

  return (
    <WorkspaceShell
      title="Reception Queue"
      subtitle="Branch clinic waiting queue and consultation check-in status."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Queue' },
      ]}
    >
      <div className="space-y-4">
        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error ? error.message : 'Unable to load queue')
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
                  <th className="px-4 py-3">Queue #</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Appointment</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-bold text-teal-700">
                      {entry.queueNumber}
                    </td>
                    <td className="px-4 py-3">
                      {entry.patient.preferredName ??
                        `${entry.patient.firstName} ${entry.patient.lastName ?? ''}`.trim()}
                      <div className="text-xs text-slate-500">
                        {entry.patient.patientNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {entry.appointment?.appointmentNumber ?? 'Walk-in'}
                    </td>
                    <td className="px-4 py-3">{entry.status}</td>
                    <td className="px-4 py-3 text-right space-x-2">
                      {entry.status === 'WAITING' && (
                        <button
                          type="button"
                          onClick={() => callMutation.mutate(entry.id)}
                          className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100"
                        >
                          Call
                        </button>
                      )}
                      {['WAITING', 'CALLED'].includes(entry.status) && (
                        <button
                          type="button"
                          onClick={() => startMutation.mutate(entry.id)}
                          className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                        >
                          Start Exam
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
                      No patients in today&apos;s queue.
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
