'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface TicketRow {
  id: string;
  ticketNumber: string;
  category: string;
  status: string;
  subject: string;
  createdAt: string;
}

export default function PortalSupportPage() {
  const [items, setItems] = useState<TicketRow[]>([]);
  const [category, setCategory] = useState('GENERAL');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<TicketRow[]>('/portal/support')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load enquiries',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await portalApiRequest('/portal/support', {
        method: 'POST',
        body: { category, subject, message },
      });
      setSubject('');
      setMessage('');
      const updated = await portalApiRequest<TicketRow[]>('/portal/support');
      setItems(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Submission failed');
    }
  }

  return (
    <PortalShell
      title="Shop Support & Enquiries"
      subtitle="Message your optical shop directly about orders, prescriptions, or billing"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleCreate}
        className="mb-6 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-4"
      >
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="GENERAL">General</option>
          <option value="ORDER">Order</option>
          <option value="APPOINTMENT">Appointment</option>
          <option value="PRESCRIPTION">Prescription</option>
          <option value="BILLING">Billing</option>
          <option value="COMPLAINT">Complaint</option>
        </select>
        <input
          required
          placeholder="Subject"
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-2"
        />
        <button
          type="submit"
          className="rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
        >
          Send Enquiry
        </button>
        <textarea
          required
          placeholder="Write your message..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm sm:col-span-4"
        />
      </form>

      <div className="space-y-3">
        {items.map((t) => (
          <Link
            key={t.id}
            href={`/portal/support/${t.id}`}
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 hover:border-sky-300"
          >
            <div>
              <div className="font-mono text-xs font-bold text-slate-500">
                {t.ticketNumber} · {t.category}
              </div>
              <div className="text-sm font-semibold text-slate-900">
                {t.subject}
              </div>
            </div>
            <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">
              {t.status}
            </span>
          </Link>
        ))}
      </div>
    </PortalShell>
  );
}
