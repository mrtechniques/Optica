'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface AppointmentRow {
  id: string;
  appointmentNumber: string;
  appointmentDate: string;
  startTime: string;
  appointmentType: string;
  status: string;
  branch: { name: string };
}

export default function PortalAppointmentsPage() {
  const [items, setItems] = useState<AppointmentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<AppointmentRow[]>('/portal/appointments')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load appointments',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell
      title="Appointments"
      subtitle="View upcoming eye tests and past visits"
      actions={
        <Link
          href="/portal/appointments/new"
          className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white"
        >
          + Book Appointment
        </Link>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-500">
            No appointments scheduled yet.
          </div>
        ) : (
          items.map((a) => (
            <Link
              key={a.id}
              href={`/portal/appointments/${a.id}`}
              className="flex flex-wrap items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
            >
              <div>
                <div className="font-mono text-sm font-bold text-slate-900">
                  {a.appointmentNumber} · {a.status}
                </div>
                <div className="text-xs text-slate-500">
                  {a.branch.name} · {a.appointmentType}
                </div>
              </div>
              <div className="text-xs text-slate-600">
                {new Date(a.startTime).toLocaleString()}
              </div>
            </Link>
          ))
        )}
      </div>
    </PortalShell>
  );
}
