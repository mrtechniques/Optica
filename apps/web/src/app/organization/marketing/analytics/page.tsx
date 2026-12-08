'use client';

import { useEffect, useState } from 'react';
import { WorkspaceShell } from '@/components/layout/workspace-shell';
import { apiRequest } from '@/lib/api-client';

interface AnalyticsSummary {
  totalLoyaltyMembers: number;
  pointsIssuedTotal: number;
  pointsRedeemedTotal: number;
  outstandingPoints: number;
  estimatedOperationalLiability: string;
  activeCampaigns: number;
  couponRedemptions: number;
  rewardedReferrals: number;
}

export default function OrganizationMarketingAnalyticsPage() {
  const [data, setData] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<AnalyticsSummary>('/marketing/dashboard')
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active)
          setError(
            err instanceof Error ? err.message : 'Failed to load analytics',
          );
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <WorkspaceShell title="Marketing & Loyalty Analytics">
      <div className="p-6">
        {error ? (
          <div className="rounded border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        ) : !data ? (
          <div className="text-sm text-slate-500">Loading analytics...</div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Issued Points</div>
              <div className="mt-1 text-2xl font-bold">
                {data.pointsIssuedTotal}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Redeemed Points</div>
              <div className="mt-1 text-2xl font-bold">
                {data.pointsRedeemedTotal}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Coupon Redemptions</div>
              <div className="mt-1 text-2xl font-bold">
                {data.couponRedemptions}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-xs text-slate-500">Rewarded Referrals</div>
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
