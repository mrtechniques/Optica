'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface RxDetail {
  id: string;
  prescriptionNumber: string;
  prescriptionType: string;
  issuedDate: string | null;
  expiryDate: string | null;
  patient: { firstName: string; lastName: string | null; patientNumber: string };
  items: Array<{
    id: string;
    eye: string;
    sphere: string | null;
    cylinder: string | null;
    axis: number | null;
    add: string | null;
    distancePd: string | null;
  }>;
}

function RxDetailContent() {
  const params = useParams<{ id: string }>();
  const [rx, setRx] = useState<RxDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<RxDetail>(`/portal/prescriptions/${params.id}`)
      .then((res) => {
        if (active) setRx(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load prescription',
          );
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  return (
    <PortalShell
      title={rx ? `Prescription ${rx.prescriptionNumber}` : 'Prescription Detail'}
      actions={
        <Link
          href="/portal/prescriptions"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
        >
          Back
        </Link>
      }
    >
      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : !rx ? (
        <div className="text-sm text-slate-500">Loading prescription...</div>
      ) : (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-white p-5">
          <div className="text-xs text-slate-600">
            Patient: <strong>{rx.patient.firstName} {rx.patient.lastName ?? ''}</strong> (
            {rx.patient.patientNumber})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2">Eye</th>
                  <th className="px-3 py-2">SPH</th>
                  <th className="px-3 py-2">CYL</th>
                  <th className="px-3 py-2">AXIS</th>
                  <th className="px-3 py-2">ADD</th>
                  <th className="px-3 py-2">PD</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rx.items.map((item) => (
                  <tr key={item.id}>
                    <td className="px-3 py-2 font-semibold">{item.eye}</td>
                    <td className="px-3 py-2">{item.sphere ?? '—'}</td>
                    <td className="px-3 py-2">{item.cylinder ?? '—'}</td>
                    <td className="px-3 py-2">{item.axis ?? '—'}</td>
                    <td className="px-3 py-2">{item.add ?? '—'}</td>
                    <td className="px-3 py-2">{item.distancePd ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </PortalShell>
  );
}

export default function PortalPrescriptionDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <RxDetailContent />
    </Suspense>
  );
}
