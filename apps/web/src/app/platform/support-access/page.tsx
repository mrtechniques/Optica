'use client';

import { useCallback, useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface SupportRequestItem {
  id: string;
  mode: string;
  status: string;
  reason: string;
  durationMinutes: number;
  ticketReference: string | null;
  expiresAt: string | null;
  createdAt: string;
  organization: { id: string; name: string };
  requestedBy: { email: string; fullName: string };
}

export default function PlatformSupportAccessPage() {
  const [requests, setRequests] = useState<SupportRequestItem[]>([]);
  const [orgs, setOrgs] = useState<Array<{ id: string; name: string }>>([]);
  const [organizationId, setOrganizationId] = useState('');
  const [mode, setMode] = useState<'READ_ONLY' | 'LIMITED_SUPPORT'>('READ_ONLY');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [reason, setReason] = useState('');
  const [ticketReference, setTicketReference] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [reqList, orgRes] = await Promise.all([
      platformApiRequest<SupportRequestItem[]>('/platform/support-access/requests'),
      platformApiRequest<{ items: Array<{ id: string; name: string }> }>(
        '/platform/organizations?limit=50',
      ),
    ]);
    setRequests(reqList);
    setOrgs(orgRes.items);
    if (!organizationId && orgRes.items[0]) {
      setOrganizationId(orgRes.items[0].id);
    }
  }, [organizationId]);

  useEffect(() => {
    let active = true;
    Promise.all([
      platformApiRequest<SupportRequestItem[]>('/platform/support-access/requests'),
      platformApiRequest<{ items: Array<{ id: string; name: string }> }>(
        '/platform/organizations?limit=50',
      ),
    ])
      .then(([reqList, orgRes]) => {
        if (!active) return;
        setRequests(reqList);
        setOrgs(orgRes.items);
        if (!organizationId && orgRes.items[0]) {
          setOrganizationId(orgRes.items[0].id);
        }
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error
              ? err.message
              : 'Failed to load support requests',
          );
      });
    return () => {
      active = false;
    };
  }, [organizationId]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await platformApiRequest('/platform/support-access/requests', {
        method: 'POST',
        body: {
          organizationId,
          mode,
          durationMinutes: Number(durationMinutes),
          reason,
          ticketReference: ticketReference || undefined,
        },
      });
      setReason('');
      setTicketReference('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request creation failed');
    }
  }

  async function act(id: string, action: 'approve' | 'reject' | 'terminate') {
    setError(null);
    try {
      await platformApiRequest(`/platform/support-access/requests/${id}/${action}`, {
        method: 'POST',
        body: {},
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${action}`);
    }
  }

  return (
    <PlatformShell
      title="Controlled Support Access"
      subtitle="Audited, time-limited READ_ONLY and LIMITED_SUPPORT sessions"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <form
        onSubmit={handleCreate}
        className="mb-6 grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-5"
      >
        <select
          required
          value={organizationId}
          onChange={(e) => setOrganizationId(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          {orgs.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <select
          value={mode}
          onChange={(e) =>
            setMode(e.target.value as 'READ_ONLY' | 'LIMITED_SUPPORT')
          }
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        >
          <option value="READ_ONLY">READ_ONLY</option>
          <option value="LIMITED_SUPPORT">LIMITED_SUPPORT</option>
        </select>
        <input
          type="number"
          min={5}
          max={480}
          value={durationMinutes}
          onChange={(e) => setDurationMinutes(Number(e.target.value))}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <input
          required
          minLength={5}
          placeholder="Support reason..."
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white"
        >
          Request Access
        </button>
      </form>

      <div className="space-y-3">
        {requests.map((req) => (
          <div
            key={req.id}
            className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4 text-sm"
          >
            <div>
              <div className="font-semibold text-slate-900">
                {req.organization.name} ·{' '}
                <span className="font-mono text-xs">{req.mode}</span> ·{' '}
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">
                  {req.status}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-600">{req.reason}</div>
              <div className="mt-1 text-xs text-slate-400">
                Requested by {req.requestedBy.fullName} ({req.durationMinutes}m)
                {req.expiresAt
                  ? ` · Expires ${new Date(req.expiresAt).toLocaleString()}`
                  : ''}
              </div>
            </div>

            <div className="flex gap-2">
              {req.status === 'PENDING' ? (
                <>
                  <button
                    type="button"
                    onClick={() => act(req.id, 'approve')}
                    className="rounded bg-emerald-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => act(req.id, 'reject')}
                    className="rounded bg-red-600 px-3 py-1 text-xs font-semibold text-white"
                  >
                    Reject
                  </button>
                </>
              ) : null}
              {req.status === 'APPROVED' ? (
                <button
                  type="button"
                  onClick={() => act(req.id, 'terminate')}
                  className="rounded bg-amber-600 px-3 py-1 text-xs font-semibold text-white"
                >
                  Terminate Now
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </PlatformShell>
  );
}
