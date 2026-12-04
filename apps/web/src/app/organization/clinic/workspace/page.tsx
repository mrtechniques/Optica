'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { FormAlert } from '@/components/ui/form-fields';
import { clinicApi } from '@/lib/clinic-api';

function OptometristWorkspaceInner() {
  const searchParams = useSearchParams();
  const initialEncounterId = searchParams.get('encounterId') ?? '';
  const queryClient = useQueryClient();

  const [encounterId, setEncounterId] = useState(initialEncounterId);
  const [odSph, setOdSph] = useState('-1.00');
  const [odCyl, setOdCyl] = useState('-0.50');
  const [odAxis, setOdAxis] = useState('90');
  const [osSph, setOsSph] = useState('-1.25');
  const [osCyl, setOsCyl] = useState('-0.25');
  const [osAxis, setOsAxis] = useState('85');
  const [distPd, setDistPd] = useState('62');
  const [actionError, setActionError] = useState<string | null>(null);
  const [issuedRxId, setIssuedRxId] = useState<string | null>(null);

  const { data: encounters } = useQuery({
    queryKey: ['clinic', 'encounters-active'],
    queryFn: () => clinicApi.listEncounters({ limit: 30 }),
  });

  const { data: activeEncounter, isLoading } = useQuery({
    queryKey: ['clinic', 'encounter', encounterId],
    queryFn: () => clinicApi.getEncounter(encounterId),
    enabled: Boolean(encounterId),
  });

  const saveRefractionMutation = useMutation({
    mutationFn: async () => {
      setActionError(null);
      await clinicApi.recordRefraction(encounterId, {
        refractionType: 'FINAL',
        eye: 'OD',
        sphere: odSph,
        cylinder: odCyl,
        axis: Number(odAxis),
        pupillaryDistance: distPd,
      });
      await clinicApi.recordRefraction(encounterId, {
        refractionType: 'FINAL',
        eye: 'OS',
        sphere: osSph,
        cylinder: osCyl,
        axis: Number(osAxis),
        pupillaryDistance: distPd,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ['clinic', 'encounter', encounterId],
      });
    },
    onError: (err) =>
      setActionError(
        err instanceof Error ? err.message : 'Failed to save refraction',
      ),
  });

  const issueRxMutation = useMutation({
    mutationFn: async () => {
      if (!activeEncounter) return;
      setActionError(null);
      const draft = await clinicApi.createPrescription({
        patientId: activeEncounter.patient.id,
        encounterId: activeEncounter.id,
        items: [
          {
            eye: 'OD',
            sphere: odSph,
            cylinder: odCyl,
            axis: Number(odAxis),
            distancePd: distPd,
          },
          {
            eye: 'OS',
            sphere: osSph,
            cylinder: osCyl,
            axis: Number(osAxis),
            distancePd: distPd,
          },
        ],
      });
      const issued = await clinicApi.issuePrescription(draft.id);
      setIssuedRxId(issued.id);
      await clinicApi.completeEncounter(activeEncounter.id);
      queryClient.invalidateQueries({
        queryKey: ['clinic', 'encounter', encounterId],
      });
    },
    onError: (err) =>
      setActionError(
        err instanceof Error ? err.message : 'Failed to issue prescription',
      ),
  });

  return (
    <WorkspaceShell
      title="Optometrist Workspace"
      subtitle="OD / OS visual acuity, objective & subjective refraction, measurements, and prescription issuance."
      breadcrumbs={[
        { label: 'Organization', href: '/organization' },
        { label: 'Clinic', href: '/organization/clinic' },
        { label: 'Workspace' },
      ]}
    >
      <div className="space-y-6">
        {actionError && <FormAlert variant="error" message={actionError} />}

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <label className="block text-xs font-medium text-slate-600 mb-1">
            Select Clinical Encounter
          </label>
          <select
            value={encounterId}
            onChange={(e) => setEncounterId(e.target.value)}
            className="w-full max-w-md rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="">Choose encounter...</option>
            {(encounters?.items ?? []).map((enc) => (
              <option key={enc.id} value={enc.id}>
                {enc.encounterNumber} —{' '}
                {enc.patient.preferredName ?? enc.patient.firstName} (
                {enc.status})
              </option>
            ))}
          </select>
        </div>

        {isLoading && (
          <div className="flex justify-center py-12">
            <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
          </div>
        )}

        {activeEncounter && (
          <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
            <div className="flex flex-wrap justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {activeEncounter.encounterNumber} —{' '}
                  {activeEncounter.patient.preferredName ??
                    activeEncounter.patient.firstName}
                </h2>
                <p className="text-xs text-slate-500">
                  Patient #: {activeEncounter.patient.patientNumber} • Status:{' '}
                  {activeEncounter.status}
                </p>
              </div>
              {issuedRxId && (
                <Link
                  href={`/organization/clinic/prescriptions/${issuedRxId}`}
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white"
                >
                  Open Issued Prescription
                </Link>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  OD (Right Eye)
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-xs text-slate-500">SPH</label>
                    <input
                      type="text"
                      value={odSph}
                      onChange={(e) => setOdSph(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">CYL</label>
                    <input
                      type="text"
                      value={odCyl}
                      onChange={(e) => setOdCyl(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">AXIS</label>
                    <input
                      type="number"
                      value={odAxis}
                      onChange={(e) => setOdAxis(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  OS (Left Eye)
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-xs text-slate-500">SPH</label>
                    <input
                      type="text"
                      value={osSph}
                      onChange={(e) => setOsSph(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">CYL</label>
                    <input
                      type="text"
                      value={osCyl}
                      onChange={(e) => setOsCyl(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">AXIS</label>
                    <input
                      type="number"
                      value={osAxis}
                      onChange={(e) => setOsAxis(e.target.value)}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="max-w-xs">
              <label className="block text-xs text-slate-600 mb-1">
                Distance PD (mm)
              </label>
              <input
                type="text"
                value={distPd}
                onChange={(e) => setDistPd(e.target.value)}
                className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={saveRefractionMutation.isPending}
                onClick={() => saveRefractionMutation.mutate()}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Save Final Refraction
              </button>
              <button
                type="button"
                disabled={issueRxMutation.isPending}
                onClick={() => issueRxMutation.mutate()}
                className="rounded-lg bg-teal-600 px-4 py-2 text-sm font-medium text-white hover:bg-teal-700"
              >
                Issue Prescription & Complete Exam
              </button>
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}

export default function OptometristWorkspacePage() {
  return (
    <Suspense
      fallback={
        <div className="flex justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-teal-600" />
        </div>
      }
    >
      <OptometristWorkspaceInner />
    </Suspense>
  );
}
