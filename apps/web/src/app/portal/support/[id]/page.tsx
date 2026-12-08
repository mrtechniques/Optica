'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface TicketDetail {
  id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  messages: Array<{
    id: string;
    senderType: string;
    body: string;
    createdAt: string;
  }>;
}

function SupportDetailContent() {
  const params = useParams<{ id: string }>();
  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [reply, setReply] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<TicketDetail>(`/portal/support/${params.id}`)
      .then((res) => {
        if (active) setTicket(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load enquiry');
      });
    return () => {
      active = false;
    };
  }, [params.id]);

  async function sendReply(e: React.FormEvent) {
    e.preventDefault();
    if (!reply.trim()) return;
    await portalApiRequest(`/portal/support/${params.id}/messages`, {
      method: 'POST',
      body: { message: reply },
    });
    setReply('');
    const updated = await portalApiRequest<TicketDetail>(
      `/portal/support/${params.id}`,
    );
    setTicket(updated);
  }

  return (
    <PortalShell
      title={ticket ? `${ticket.ticketNumber} · ${ticket.subject}` : 'Enquiry'}
      actions={
        <Link
          href="/portal/support"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs"
        >
          Back
        </Link>
      }
    >
      {error ? (
        <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : !ticket ? (
        <div className="text-sm text-slate-500">Loading thread...</div>
      ) : (
        <div className="max-w-2xl space-y-4">
          <div className="space-y-2">
            {ticket.messages.map((m) => (
              <div
                key={m.id}
                className="rounded-lg border border-slate-200 bg-white p-3 text-sm"
              >
                <div className="text-xs font-semibold text-slate-500">
                  {m.senderType} · {new Date(m.createdAt).toLocaleString()}
                </div>
                <div className="mt-1 text-slate-800">{m.body}</div>
              </div>
            ))}
          </div>
          <form onSubmit={sendReply} className="flex gap-2">
            <input
              required
              placeholder="Write a reply..."
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            />
            <button
              type="submit"
              className="rounded-md bg-sky-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Reply
            </button>
          </form>
        </div>
      )}
    </PortalShell>
  );
}

export default function PortalSupportDetailPage() {
  return (
    <Suspense fallback={<div className="p-6 text-sm">Loading...</div>}>
      <SupportDetailContent />
    </Suspense>
  );
}
