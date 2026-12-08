'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface PrescriptionRow {
  id: string;
  prescriptionNumber: string;
  prescriptionType: string;
  issuedDate: string | null;
  expiryDate: string | null;
  patient: { firstName: string; lastName: string | null };
}

export default function PortalPrescriptionsPage() {
  const [items, setItems] = useState<PrescriptionRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<{ prescriptions: PrescriptionRow[] }>(
      '/portal/prescriptions',
    )
      .then((res) => {
        if (active) setItems(res.prescriptions);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load prescriptions',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell
      title="My Prescriptions"
      subtitle="Authorized optical prescriptions issued for you and approved dependents"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No authorized prescriptions found.
          </div>
        ) : (
          items.map((rx) => (
            <Link
              key={rx.id}
              href={`/portal/prescriptions/${rx.id}`}
              className="flex flex-wrap items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {rx.prescriptionNumber}
                </div>
                <div className="text-xs text-slate-500">
                  Patient: {rx.patient.firstName} {rx.patient.lastName ?? ''} ·{' '}
                  {rx.prescriptionType}
                </div>
              </div>
              <div className="text-xs text-slate-600">
                Issued:{' '}
                {rx.issuedDate
                  ? new Date(rx.issuedDate).toLocaleDateString()
                  : '—'}
              </div>
            </Link>
          ))
        )}
      </div>
    </PortalShell>
  );
}
