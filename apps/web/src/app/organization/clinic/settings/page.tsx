'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

export default function ClinicSettingsPage() {
  const queryClient = useQueryClient();
  const [duration, setDuration] = useState('');
  const [validDays, setValidDays] = useState('');
  const [queuePrefix, setQueuePrefix] = useState('');
  const [saved, setSaved] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ['clinic', 'settings'],
    queryFn: () => clinicApi.getSettings(),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      clinicApi.updateSettings({
        defaultAppointmentDurationMin: Number(
          duration || data?.defaultAppointmentDurationMin || 30,
        ),
        defaultPrescriptionValidDays: Number(
          validDays || data?.defaultPrescriptionValidDays || 365,
        ),
        queuePrefix: queuePrefix || String(data?.queuePrefix || 'Q'),
      }),
    onSuccess: () => {
      setSaved(true);
      queryClient.invalidateQueries({ queryKey: ['clinic', 'settings'] });
    },
  });

  return (
    <WorkspaceShell
      title="Clinic Settings"
      subtitle="Configure branch appointment durations, prescription validity, and queue prefix."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Settings' },
      ]}
    >
      <div className="max-w-xl space-y-4">
        {error && (
          <FormAlert
            variant="error"
            message={
              error instanceof Error ? error.message : 'Unable to load settings'
            }
          />
        )}
        {saved && (
          <FormAlert variant="success" message="Clinic settings updated." />
        )}

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        ) : (
          data && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Default Appointment Duration (minutes)
                </label>
                <input
                  type="number"
                  defaultValue={String(data.defaultAppointmentDurationMin ?? 30)}
                  onChange={(e) => setDuration(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Default Prescription Validity (days)
                </label>
                <input
                  type="number"
                  defaultValue={String(data.defaultPrescriptionValidDays ?? 365)}
                  onChange={(e) => setValidDays(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Queue Prefix
                </label>
                <input
                  type="text"
                  defaultValue={String(data.queuePrefix ?? 'Q')}
                  onChange={(e) => setQueuePrefix(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={updateMutation.isPending}
                onClick={() => updateMutation.mutate()}
                className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
              >
                Save Settings
              </button>
            </div>
          )
        )}
      </div>
    </WorkspaceShell>
  );
}
