'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface RefundRow {
  id: string;
  status: string;
  amount: string;
  reason: string;
  providerRefundId: string | null;
  organization: { id: string; name: string };
}

export default function PlatformSubscriptionRefundsPage() {
  const [items, setItems] = useState<RefundRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    platformApiRequest<RefundRow[]>('/platform/subscriptions/refunds')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load refunds');
      });
    return () => {
      active = false;
    };
  }, []);

  async function approve(id: string) {
    setError(null);
    try {
      await platformApiRequest(`/platform/subscriptions/refunds/${id}/approve`, {
        method: 'POST',
      });
      const updated = await platformApiRequest<RefundRow[]>(
        '/platform/subscriptions/refunds',
      );
      setItems(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  }

  return (
    <PlatformShell
      title="Subscription Refunds"
      subtitle="Approve and process full or partial subscription refunds"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="space-y-3">
        {items.map((r) => (
          <div
            key={r.id}
            className="flex items-center justify-between rounded-lg border border-slate-200 bg-white p-4 text-sm"
          >
            <div>
              <div className="font-semibold">
                {r.organization.name} · ₹{r.amount} ({r.status})
              </div>
              <div className="text-xs text-slate-600">{r.reason}</div>
            </div>
            {r.status === 'REQUESTED' ? (
              <button
                type="button"
                onClick={() => approve(r.id)}
                className="rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white"
              >
                Approve & Process
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </PlatformShell>
  );
}
