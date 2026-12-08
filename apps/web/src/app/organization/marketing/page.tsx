'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface MarketingDashboardData {
  totalLoyaltyMembers: number;
  pointsIssuedTotal: number;
  pointsRedeemedTotal: number;
  outstandingPoints: number;
  estimatedOperationalLiability: string;
  activeCampaigns: number;
  couponRedemptions: number;
  rewardedReferrals: number;
}

export default function OrganizationMarketingPage() {
  const [data, setData] = useState<MarketingDashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<MarketingDashboardData>('/marketing/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Marketing & Loyalty">
      <div className="space-y-6 p-6">
        <div className="flex flex-wrap gap-2">
          <Link
            href="/organization/marketing/loyalty"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white"
          >
            Loyalty Console
          </Link>
          <Link
            href="/organization/marketing/campaigns"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Campaigns
          </Link>
          <Link
            href="/organization/marketing/segments"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Segments
          </Link>
          <Link
            href="/organization/marketing/coupons"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Coupons
          </Link>
          <Link
            href="/organization/marketing/rewards"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Rewards
          </Link>
          <Link
            href="/organization/marketing/tiers"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Tiers
          </Link>
          <Link
            href="/organization/marketing/referrals"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Referrals
          </Link>
          <Link
            href="/organization/marketing/analytics"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium"
          >
            Analytics
          </Link>
        </div>

        {error ? (
          <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        ) : null}

        {!data ? (
          <div className="text-sm text-slate-500">Loading marketing metrics...</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Loyalty Members</div>
              <div className="mt-1 text-2xl font-bold">
                {data.totalLoyaltyMembers}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {data.outstandingPoints} outstanding pts
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">
                Points Issued / Redeemed
              </div>
              <div className="mt-1 text-2xl font-bold">
                {data.pointsIssuedTotal} / {data.pointsRedeemedTotal}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                Est. operational liability: ₹{data.estimatedOperationalLiability}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">
                Campaigns & Coupons
              </div>
              <div className="mt-1 text-2xl font-bold">{data.activeCampaigns}</div>
              <div className="mt-1 text-xs text-slate-500">
                {data.couponRedemptions} coupon redemptions
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Referral Conversions</div>
              <div className="mt-1 text-2xl font-bold">
                {data.rewardedReferrals}
              </div>
            </div>
          </div>
        )}
      </div>
    </WorkspaceShell>
  );
}
