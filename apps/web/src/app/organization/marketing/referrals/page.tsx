'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface ReferralRow {
  id: string;
  referralCode: string;
  status: string;
  referrerCustomer: { displayName: string };
  referredCustomer: { displayName: string };
}

export default function OrganizationMarketingReferralsPage() {
  const [items, setItems] = useState<ReferralRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<ReferralRow[]>('/marketing/referrals')
      .then((res) => {
        if (active) setItems(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load referrals',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Customer Referrals">
      <div className="p-6">
        {error ? (
          <div className="mb-4 rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : null}
        <div className="space-y-2">
          {items.map((r) => (
            <div
              key={r.id}
              className="flex justify-between rounded-lg border border-slate-200 bg-white p-4 text-xs"
            >
              <div>
                <span className="font-mono font-bold">{r.referralCode}</span> ·{' '}
                {r.referrerCustomer.displayName} →{' '}
                {r.referredCustomer.displayName}
              </div>
              <span className="font-semibold">{r.status}</span>
            </div>
          ))}
        </div>
      </div>
    </WorkspaceShell>
  );
}
