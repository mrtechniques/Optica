'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface BranchRow {
  id: string;
  name: string;
  city: string | null;
}

export default function PortalBookAppointmentPage() {
  const router = useRouter();
  const [branches, setBranches] = useState<BranchRow[]>([]);
  const [branchId, setBranchId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState('10:30');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    portalApiRequest<BranchRow[]>('/portal/branches')
      .then((res) => {
        if (!active) return;
        setBranches(res);
        if (res[0]) setBranchId(res[0].id);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load branches');
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleBook(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const startTime = new Date(`${date}T${slot}:00.000Z`);
      const endTime = new Date(startTime.getTime() + 30 * 60 * 1000);
      await portalApiRequest('/portal/appointments', {
        method: 'POST',
        body: {
          branchId,
          appointmentDate: date,
          startTime: startTime.toISOString(),
          endTime: endTime.toISOString(),
          reason: reason || undefined,
        },
      });
      router.push('/portal/appointments');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Booking failed');
    } finally {
      setSaving(false);
    }
  }

  return (
    <PortalShell title="Book Eye Test Appointment">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleBook}
        className="max-w-lg space-y-4 rounded-lg border border-slate-200 bg-white p-6"
      >
        <select
          required
          value={branchId}
          onChange={(e) => setBranchId(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          {branches.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} {b.city ? `(${b.city})` : ''}
            </option>
          ))}
        </select>
        <input
          type="date"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <select
          value={slot}
          onChange={(e) => setSlot(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="10:30">10:30 AM</option>
          <option value="12:00">12:00 PM</option>
          <option value="15:30">03:30 PM</option>
          <option value="17:30">05:30 PM</option>
        </select>
        <input
          placeholder="Reason for visit (optional)"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          disabled={saving}
          className="w-full rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
        >
          {saving ? 'Booking...' : 'Confirm Request'}
        </button>
      </form>
    </PortalShell>
  );
}
