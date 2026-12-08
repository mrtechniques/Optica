'use client';

import { useEffect, useState } from 'react';
import { PlatformShell } from '@/components/platform/platform-shell';
import { platformApiRequest } from '@/lib/platform-api';

interface SubRow {
  id: string;
  status: string;
  billingCycle: string;
  organization: { id: string; name: string; status: string };
  plan: { id: string; code: string; name: string };
}

export default function PlatformSubscriptionAnalyticsPage() {
  const [subs, setSubs] = useState<SubRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    platformApiRequest<SubRow[]>('/platform/subscriptions/list')
      .then((res) => {
        if (active) setSubs(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load analytics');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PlatformShell
      title="Subscription & Revenue Analytics"
      subtitle="Organization-level plan distribution and billing cycles"
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Organization</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Cycle</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {subs.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-2.5 font-medium">{s.organization.name}</td>
                <td className="px-4 py-2.5">{s.plan.name}</td>
                <td className="px-4 py-2.5">{s.billingCycle}</td>
                <td className="px-4 py-2.5">{s.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PlatformShell>
  );
}
