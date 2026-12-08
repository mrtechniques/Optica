'use client';

import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface ReferralsResponse {
  program: {
    name: string;
    referrerBonusPoints: number;
    referredBonusPoints: number;
  } | null;
  referrals: Array<{
    id: string;
    referralCode: string;
    status: string;
    createdAt: string;
  }>;
}

export default function PortalLoyaltyReferralsPage() {
  const [data, setData] = useState<ReferralsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<ReferralsResponse>('/portal/loyalty/referrals')
      .then((res) => {
        if (active) setData(res);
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
    <PortalShell title="My Referrals">
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!data ? (
        <div className="text-sm text-slate-500">Loading referrals...</div>
      ) : (
        <div className="space-y-4">
          {data.program ? (
            <div className="rounded-lg border border-slate-200 bg-white p-4 text-xs text-slate-700">
              <strong>{data.program.name}</strong>: Earn{' '}
              <strong>{data.program.referrerBonusPoints} pts</strong> when a
              referred friend completes a qualifying purchase.
            </div>
          ) : null}
          <div className="space-y-2">
            {data.referrals.map((r) => (
              <div
                key={r.id}
                className="flex justify-between rounded-lg border border-slate-200 bg-white p-3 text-xs"
              >
                <span className="font-mono font-semibold">{r.referralCode}</span>
                <span>{r.status}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </PortalShell>
  );
}
