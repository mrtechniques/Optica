'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function NewAppointmentPage() {
  const router = useRouter();
  const [patientId, setPatientId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('10:00');
  const [durationMinutes, setDurationMinutes] = useState('30');
  const [appointmentType, setAppointmentType] = useState('ROUTINE_EYE_TEST');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data: patients } = useQuery({
    queryKey: ['clinic', 'patients-select'],
    queryFn: () => clinicApi.listPatients({ limit: 50 }),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const startIso = new Date(`${date}T${time}:00`).toISOString();
      return clinicApi.createAppointment({
        patientId,
        appointmentDate: date,
        startTime: startIso,
        durationMinutes: Number(durationMinutes || 30),
        appointmentType,
        reason: reason || null,
      });
    },
    onSuccess: () => {
      router.push('/organization/clinic/appointments');
    },
    onError: (err) => {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to book appointment',
      );
    },
  });

  return (
    <WorkspaceShell
      title="Book Appointment"
      subtitle="Schedule an eye examination or consultation for a registered patient."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Appointments', href: '/organization/clinic/appointments' },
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
                  {p.patientNumber} —{' '}
                  {p.preferredName ?? `${p.firstName} ${p.lastName ?? ''}`}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Start Time
              </label>
              <input
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Duration (min)
              </label>
              <input
                type="number"
                min={5}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Appointment Type
              </label>
              <select
                value={appointmentType}
                onChange={(e) => setAppointmentType(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="ROUTINE_EYE_TEST">Routine Eye Test</option>
                <option value="COMPREHENSIVE_EYE_EXAM">
                  Comprehensive Eye Exam
                </option>
                <option value="FOLLOW_UP">Follow-up</option>
                <option value="CONTACT_LENS_CONSULTATION">
                  Contact Lens Consultation
                </option>
                <option value="VISION_ASSESSMENT">Vision Assessment</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Reason / Remarks
              </label>
              <input
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Optional visit reason"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={!patientId || createMutation.isPending}
            onClick={() => createMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {createMutation.isPending && (
              <Loader2 className="h-4 w-4 animate-spin" />
            )}
            Book Appointment
          </button>
        </div>
      </div>
    </WorkspaceShell>
  );
}
