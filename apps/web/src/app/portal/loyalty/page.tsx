'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { PortalShell } from '@/components/portal/portal-shell';
import { portalApiRequest } from '@/lib/portal-api';

interface PortalLoyaltyOverview {
  account: {
    accountNumber: string;
    pointsBalance: number;
    lifetimeEarned: number;
    lifetimeRedeemed: number;
    tier: { name: string; code: string } | null;
  } | null;
  program: {
    name: string;
    pointMonetaryValue: string;
    minRedemptionPoints: number;
  } | null;
  availableRewardsCount: number;
}

export default function PortalLoyaltyPage() {
  const [data, setData] = useState<PortalLoyaltyOverview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    portalApiRequest<PortalLoyaltyOverview>('/portal/loyalty')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load loyalty');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <PortalShell
      title="Loyalty & Rewards"
      subtitle="Track your points, tier benefits, rewards, coupons, and referrals"
      actions={
        <div className="flex flex-wrap gap-2">
          <Link
            href="/portal/loyalty/points"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Points History
          </Link>
          <Link
            href="/portal/loyalty/rewards"
            className="rounded-md bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Rewards
          </Link>
          <Link
            href="/portal/loyalty/coupons"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Coupons
          </Link>
          <Link
            href="/portal/loyalty/referrals"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Referrals
          </Link>
        </div>
      }
    >
      {error ? (
        <div className="mb-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {!data ? (
        <div className="text-sm text-slate-500">Loading loyalty account...</div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Available Points</div>
            <div className="mt-1 text-2xl font-bold text-slate-900">
              {data.account?.pointsBalance ?? 0}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Account: {data.account?.accountNumber ?? 'N/A'}
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Membership Tier</div>
            <div className="mt-1 text-lg font-bold text-sky-700">
              {data.account?.tier?.name ?? 'Standard Member'}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              Lifetime earned: {data.account?.lifetimeEarned ?? 0} pts
            </div>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="text-xs text-slate-500">Rewards & Programme</div>
            <div className="mt-1 text-sm font-semibold">
              {data.availableRewardsCount} available rewards
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {data.program?.name ?? 'Loyalty Programme'}
            </div>
          </div>
        </div>
      )}
    </PortalShell>
  );
}
