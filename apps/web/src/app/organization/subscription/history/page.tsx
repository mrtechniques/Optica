'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface HistoryRow {
  id: string;
  eventType: string;
  previousStatus: string | null;
  newStatus: string | null;
  reason: string | null;
  createdAt: string;
}

export default function OrganizationSubscriptionHistoryPage() {
  const [items, setItems] = useState<HistoryRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<HistoryRow[]>('/subscriptions/history')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load history');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Subscription History">
      <div className="space-y-4 p-6">
        <h1 className="text-xl font-bold text-slate-900">
          Subscription History
        </h1>
        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        <div className="space-y-2">
          {items.map((h) => (
            <div
              key={h.id}
              className="flex flex-wrap justify-between rounded-lg border border-slate-200 bg-white p-3 text-xs"
            >
              <div>
                <span className="font-mono font-semibold">{h.eventType}</span>
                {h.reason ? (
                  <span className="ml-2 text-slate-600">{h.reason}</span>
                ) : null}
              </div>
              <div className="text-slate-500">
                {new Date(h.createdAt).toLocaleString()}
              </div>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
