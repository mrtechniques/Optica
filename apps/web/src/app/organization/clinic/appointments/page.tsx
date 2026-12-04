'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Search } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function ClinicAppointmentsPage() {
  const queryClient = useQueryClient();
  const [date, setDate] = useState('');
  const [search, setSearch] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'appointments', date, search],
    queryFn: () =>
      clinicApi.listAppointments({
        date: date || undefined,
        search: search || undefined,
        limit: 50,
      }),
  });

  const checkInMutation = useMutation({
    mutationFn: (id: string) => clinicApi.checkInAppointment(id),
    onSuccess: () => {
      setActionError(null);
      queryClient.invalidateQueries({ queryKey: ['clinic', 'appointments'] });
    },
    onError: (err) =>
      setActionError(err instanceof Error ? err.message : 'Check-in failed'),
  });

  return (
    <WorkspaceShell
      title="Clinic Appointments"
      subtitle="Daily clinic schedule, appointment check-ins, and clinician assignments."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Appointments' },
      ]}
      actions={
        <Link
          href="/organization/clinic/appointments/new"
          className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
        >
          <Plus className="h-4 w-4" />
          New Appointment
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 rounded-xl border border-slate-200 bg-white p-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search appointment # or patient..."
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
            />
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
          />
        </div>

        {(error || actionError) && (
          <FormAlert
            variant="error"
            message={
              actionError ||
              (error instanceof Error
                ? error.message
                : 'Failed to load appointments')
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
                  <th className="px-4 py-3">Appt #</th>
                  <th className="px-4 py-3">Patient</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Time</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.items ?? []).map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium">
                      {a.appointmentNumber}
                    </td>
                    <td className="px-4 py-3">
                      {a.patient.preferredName ??
                        `${a.patient.firstName} ${a.patient.lastName ?? ''}`.trim()}
                      <div className="text-xs text-slate-500">
                        {a.patient.patientNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3">{a.appointmentType}</td>
                    <td className="px-4 py-3">
                      {new Date(a.startTime).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      {a.status}
                      {a.queueEntry ? ` (${a.queueEntry.queueNumber})` : ''}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {['REQUESTED', 'CONFIRMED'].includes(a.status) && (
                        <button
                          type="button"
                          onClick={() => checkInMutation.mutate(a.id)}
                          className="rounded bg-teal-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-teal-700"
                        >
                          Check In
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {(data?.items ?? []).length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No appointments scheduled for this date.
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
