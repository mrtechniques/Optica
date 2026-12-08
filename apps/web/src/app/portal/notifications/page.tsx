'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface NotificationRow {
  id: string;
  renderedSubject: string | null;
  renderedBody: string;
  status: string;
  readAt: string | null;
  createdAt: string;
}

export default function PortalNotificationsPage() {
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<NotificationRow[]>('/portal/notifications')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load notifications',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  async function markAllRead() {
    await portalApiRequest('/portal/notifications/read-all', { method: 'POST' });
    const updated = await portalApiRequest<NotificationRow[]>(
      '/portal/notifications',
    );
    setItems(updated);
  }

  return (
    <PortalShell
      title="Notifications"
      actions={
        <button
          type="button"
          onClick={markAllRead}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
        >
          Mark All Read
        </button>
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
            No notifications yet.
          </div>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className="rounded-lg border border-slate-200 bg-white p-4 text-sm"
            >
              <div className="font-semibold text-slate-900">
                {n.renderedSubject ?? 'Update from your optical shop'}
              </div>
              <div className="mt-1 text-xs text-slate-600">{n.renderedBody}</div>
              <div className="mt-1 text-[11px] text-slate-400">
                {new Date(n.createdAt).toLocaleString()} · {n.status}
              </div>
            </div>
          ))
        )}
      </div>
    </PortalShell>
  );
}
