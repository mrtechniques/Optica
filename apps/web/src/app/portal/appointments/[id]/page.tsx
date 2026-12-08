'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface AppointmentDetail {
  id: string;
  appointmentNumber: string;
  status: string;
  appointmentType: string;
  startTime: string;
  branch: { name: string; city: string | null };
}

function AppointmentDetailContent() {
  const params = useParams<{ id: string }>();
  const [apt, setApt] = useState<AppointmentDetail | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<AppointmentDetail>(`/portal/appointments/${params.id}`)
      .then((res) => {
        if (active) setApt(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load appointment',
          );
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function cancel() {
    setError(null);
    try {
      await portalApiRequest(`/portal/appointments/${params.id}/cancel`, {
        method: 'POST',
        body: { reason: reason.trim() || 'Cancelled by customer' },
      });
      const updated = await portalApiRequest<AppointmentDetail>(
        `/portal/appointments/${params.id}`,
      );
      setApt(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cancellation failed');
    }
  }

  return (
    <PortalShell
      title={apt ? `Appointment ${apt.appointmentNumber}` : 'Appointment Detail'}
      actions={
        <Link
          href="/portal/appointments"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs"
        >
          Back
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!apt ? (
        <div className="text-sm text-slate-500">Loading appointment...</div>
      ) : (
        <div className="max-w-lg space-y-4 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <div>
            <strong>Status:</strong> {apt.status}
          </div>
          <div>
            <strong>Branch:</strong> {apt.branch.name}
          </div>
          <div>
            <strong>When:</strong> {new Date(apt.startTime).toLocaleString()}
          </div>
          {['REQUESTED', 'CONFIRMED'].includes(apt.status) ? (
            <div className="flex gap-2 pt-2">
              <input
                placeholder="Cancellation reason..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={cancel}
                className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Cancel
              </button>
            </div>
          ) : null}
        </div>
      )}
    </PortalShell>
  );
}

export default function PortalAppointmentDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <AppointmentDetailContent />
    </Suspense>
  );
}
